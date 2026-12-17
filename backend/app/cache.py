import hashlib
import json
import sqlite3
import threading
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path

from app.config import PROMPT_VERSION


@dataclass(frozen=True)
class CachedHint:
    hint: str
    flagged: bool
    created_at: str


def normalize_text(text: str) -> str:
    """Collapse whitespace and lowercase for deterministic cache keying."""
    return " ".join(text.split()).strip().lower()


def compute_problem_hash(title: str, statement: str) -> str:
    """Compute SHA-256 hash of normalized title and problem statement."""
    payload = f"{normalize_text(title)}\n{normalize_text(statement)}"
    return hashlib.sha256(payload.encode("utf-8")).hexdigest()


class HintCache:
    """SQLite-backed cache for progressive problem hints."""

    def __init__(self, db_path: str) -> None:
        self.db_path = db_path
        self._lock = threading.Lock()
        if db_path != ":memory:":
            Path(db_path).parent.mkdir(parents=True, exist_ok=True)
        self._conn = sqlite3.connect(db_path, check_same_thread=False)
        self._init_schema()

    def _init_schema(self) -> None:
        with self._lock:
            cols = {
                row[1]
                for row in self._conn.execute("PRAGMA table_info(hint_cache)").fetchall()
            }
            if cols and "prompt_version" not in cols:
                # Drop legacy 4-level cache table so old entries are never served.
                self._conn.execute("DROP TABLE hint_cache")

            self._conn.execute(
                """
                CREATE TABLE IF NOT EXISTS hint_cache (
                    problem_hash TEXT NOT NULL,
                    level INTEGER NOT NULL,
                    prompt_version TEXT NOT NULL,
                    previous_hints_json TEXT NOT NULL,
                    hint TEXT NOT NULL,
                    flagged INTEGER NOT NULL DEFAULT 0,
                    created_at TEXT NOT NULL,
                    PRIMARY KEY (problem_hash, level, prompt_version)
                )
                """
            )
            self._conn.commit()

    def get(
        self,
        problem_hash: str,
        level: int,
        previous_hints: list[str],
        prompt_version: str = PROMPT_VERSION,
    ) -> CachedHint | None:
        """Return cached hint only if previous_hints and prompt_version match."""
        normalized_prev = [h.strip() for h in previous_hints]
        with self._lock:
            row = self._conn.execute(
                """
                SELECT hint, flagged, created_at, previous_hints_json
                FROM hint_cache
                WHERE problem_hash = ? AND level = ? AND prompt_version = ?
                """,
                (problem_hash, level, prompt_version),
            ).fetchone()

        if row is None:
            return None

        hint, flagged, created_at, previous_hints_json = row
        if json.loads(previous_hints_json) != normalized_prev:
            return None

        return CachedHint(hint=hint, flagged=bool(flagged), created_at=created_at)

    def set(
        self,
        problem_hash: str,
        level: int,
        previous_hints: list[str],
        hint: str,
        flagged: bool,
        prompt_version: str = PROMPT_VERSION,
    ) -> None:
        """Store or update a hint in the SQLite cache."""
        normalized_prev = [h.strip() for h in previous_hints]
        created_at = datetime.now(timezone.utc).isoformat()
        with self._lock:
            self._conn.execute(
                """
                INSERT OR REPLACE INTO hint_cache (
                    problem_hash, level, prompt_version, previous_hints_json, hint, flagged, created_at
                )
                VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    problem_hash,
                    level,
                    prompt_version,
                    json.dumps(normalized_prev),
                    hint,
                    int(flagged),
                    created_at,
                ),
            )
            self._conn.commit()

    def close(self) -> None:
        with self._lock:
            self._conn.close()
