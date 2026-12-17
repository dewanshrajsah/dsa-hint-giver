import sqlite3

from app.cache import HintCache, compute_problem_hash
from app.config import PROMPT_VERSION


def test_problem_hash_normalizes_whitespace_and_case() -> None:
    h1 = compute_problem_hash("  Two   Sum ", "Given an   array\nof integers.")
    h2 = compute_problem_hash("two sum", "given an array of integers.")
    assert h1 == h2


def test_cache_roundtrip_and_chain_matching() -> None:
    cache = HintCache(":memory:")
    try:
        phash = compute_problem_hash("Two Sum", "Find two numbers.")
        assert cache.get(phash, 1, []) is None

        cache.set(phash, 1, [], "Consider storing seen values.", False)
        hit = cache.get(phash, 1, [])
        assert hit is not None
        assert hit.hint == "Consider storing seen values."
        assert hit.flagged is False
        assert hit.created_at

        # Mismatched previousHints chain should miss
        cache.set(phash, 2, ["Consider storing seen values."], "Check complement.", False)
        assert cache.get(phash, 2, ["Different hint"]) is None
        hit2 = cache.get(phash, 2, ["Consider storing seen values."])
        assert hit2 is not None
        assert hit2.hint == "Check complement."

        # Different prompt_version should miss
        assert cache.get(phash, 1, [], prompt_version="v1-4level") is None
        cache.set(phash, 1, [], "Old hint", False, prompt_version="v1-4level")
        assert cache.get(phash, 1, [], prompt_version=PROMPT_VERSION).hint == "Consider storing seen values."
    finally:
        cache.close()


def test_cache_migrates_legacy_table_without_prompt_version(tmp_path) -> None:
    db_path = str(tmp_path / "legacy.db")
    conn = sqlite3.connect(db_path)
    conn.execute(
        """
        CREATE TABLE hint_cache (
            problem_hash TEXT NOT NULL,
            level INTEGER NOT NULL,
            previous_hints_json TEXT NOT NULL,
            hint TEXT NOT NULL,
            flagged INTEGER NOT NULL DEFAULT 0,
            created_at TEXT NOT NULL,
            PRIMARY KEY (problem_hash, level)
        )
        """
    )
    phash = compute_problem_hash("Two Sum", "Find two numbers.")
    conn.execute(
        "INSERT INTO hint_cache VALUES (?, 1, '[]', 'Legacy 4-level hint', 0, '2026-01-01T00:00:00Z')",
        (phash,),
    )
    conn.commit()
    conn.close()

    cache = HintCache(db_path)
    try:
        assert cache.get(phash, 1, []) is None
    finally:
        cache.close()
