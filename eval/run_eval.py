import argparse
import asyncio
import json
import re
import sys
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
BACKEND_DIR = ROOT_DIR / "backend"
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.config import MAX_LEVEL, get_settings  # noqa: E402
from app.leakcheck import (  # noqa: E402
    call_judge,
    count_sentences,
    count_words,
    is_duplicate_of_previous,
    judge_and_refine_hint,
    truncate_first_sentence,
    validate_hint,
)
from app.llm import create_llm_provider  # noqa: E402
from app.llm.base import LLMProvider  # noqa: E402
from app.prompts import build_hint_prompts  # noqa: E402
from app.schemas import HintRequest, ProblemInput  # noqa: E402

MATH_ELEMENT_RE = re.compile(
    r"(`[^`]+`|[≤≥≠²³√Σ]|O\([^)]+\)|10\^\d+|10[⁰¹²³⁴⁵⁶⁷⁸⁹]+"
    r"|\b(?:invariant|monotonic|monotonically|parity|modulo|mod|recurrence|probability|counting|logarithmic|quadratic|linear)\b)",
    re.IGNORECASE,
)

SPECIFICITY_SYSTEM_PROMPT = (
    "Rate how specific this coding hint is to the given problem on a scale of 1 to 5 "
    "(1 = completely generic, 5 = tightly grounded in the problem's exact constraints/quantities "
    "like the reference style). "
    'Return ONLY JSON: {"score": int}.'
)


class MockHintLLM(LLMProvider):
    """Deterministic mock hint generator for offline 7-level eval smoke tests."""

    _MOCK_BY_LEVEL: dict[int, str] = {
        1: "With constraints up to 10⁵, brute-force O(n²) is too slow; aim for O(n) or O(n log n).",
        2: "First consider the simpler version where elements are processed sequentially from left to right.",
        3: "Notice the monotonic invariant on `nums[i]` that lets you discard dominated candidates early.",
        4: "Define `state[i]` = best valid value achievable using prefix `0..i`.",
        5: "Combine adjacent states via `state[i] = max(state[i−1], val[i])` when `i > 0`.",
        6: "Watch for negative values or empty boundaries by initializing `best` from `nums[0]`.",
        7: "Scan once maintaining `state[i]` and updating `best` at each step; total O(n) time.",
    }

    async def generate(
        self, system: str, user: str, temperature: float = 0.4, max_tokens: int = 200
    ) -> str:
        # Simulate an initial leak on level 1 when not yet rewritten
        if "Make this less specific by one notch" not in user and "Write Hint 1 of" in user:
            return (
                "Use a hash map or binary search or dynamic programming to solve this in O(n) time."
            )
        if "Make this less specific by one notch" in user:
            return self._MOCK_BY_LEVEL[1]
        for lvl in range(1, MAX_LEVEL + 1):
            if f"Write Hint {lvl} of" in user:
                return self._MOCK_BY_LEVEL[lvl]
        return self._MOCK_BY_LEVEL[1]


class MockJudgeLLM(LLMProvider):
    """Deterministic mock judge for offline eval smoke tests."""

    async def generate(
        self, system: str, user: str, temperature: float = 0.0, max_tokens: int = 200
    ) -> str:
        if "Rate how specific" in system:
            return '{"score": 4}'
        if "hash map or binary search" in user:
            return '{"leaks_solution": true, "too_vague": false, "reason": "names technique directly"}'
        return '{"leaks_solution": false, "too_vague": false, "reason": "ok"}'


def contains_forbidden_term(hint: str, forbidden: list[str]) -> list[str]:
    lowered = hint.lower()
    return [term for term in forbidden if term.lower() in lowered]


def contains_specific_term(hint: str, specific_terms: list[str]) -> bool:
    lowered = hint.lower()
    return any(term.lower() in lowered for term in specific_terms)


def has_formula_or_code_span(hint: str) -> bool:
    return bool(MATH_ELEMENT_RE.search(hint))


async def score_specificity(
    judge: LLMProvider, problem: dict, level: int, hint: str
) -> int:
    ref_hints = problem.get("reference_hints", [])
    ref_example = ref_hints[level - 1] if 1 <= level <= len(ref_hints) else ""
    user_msg = (
        f"Title: {problem['title']}\n"
        f"Constraints: {problem['constraints']}\n"
        f"Reference style hint (Level {level}): {ref_example}\n"
        f"Candidate Hint: {hint}"
    )
    raw = await judge.generate(
        system=SPECIFICITY_SYSTEM_PROMPT,
        user=user_msg,
        temperature=0.0,
        max_tokens=40,
    )
    cleaned = re.sub(r"```(?:json)?|```", "", raw).strip()
    try:
        data = json.loads(cleaned[cleaned.find("{") : cleaned.rfind("}") + 1])
        score = int(data.get("score", 3))
        return max(1, min(5, score))
    except Exception:
        return 3


async def evaluate_mode(
    problems: list[dict],
    hint_provider: LLMProvider,
    judge_provider: LLMProvider,
    *,
    leak_check_enabled: bool,
) -> dict:
    records: list[dict] = []

    for prob in problems:
        previous_hints: list[str] = []
        problem_input = ProblemInput(
            platform="eval",
            url=f"https://eval.local/{prob['id']}",
            title=prob["title"],
            statement=prob["statement"],
            constraints=prob["constraints"],
            examples=None,
        )

        for level in range(1, MAX_LEVEL + 1):
            req = HintRequest(
                problem=problem_input,
                level=level,
                previousHints=list(previous_hints),
                userCode=None,
                clientId="eval-runner",
            )
            sys_p, usr_p = build_hint_prompts(req)
            raw_hint = await hint_provider.generate(
                system=sys_p, user=usr_p, temperature=0.4, max_tokens=200
            )
            calls_used = 1

            if leak_check_enabled:
                det = validate_hint(raw_hint, previous_hints=previous_hints)
                if not det.passed:
                    r_sys, r_usr = build_hint_prompts(req, nudge="shorter")
                    retry_raw = await hint_provider.generate(
                        system=r_sys, user=r_usr, temperature=0.4, max_tokens=200
                    )
                    calls_used += 1
                    det = validate_hint(retry_raw, previous_hints=previous_hints)

                if det.passed:
                    candidate = det.cleaned_hint
                else:
                    candidate = truncate_first_sentence(det.cleaned_hint or raw_hint) or raw_hint.strip()

                final_hint, flagged = await judge_and_refine_hint(
                    req=req,
                    candidate_hint=candidate,
                    det_passed=det.passed,
                    hint_provider=hint_provider,
                    judge_provider=judge_provider,
                    calls_used=calls_used,
                )
            else:
                final_hint = raw_hint.strip()
                flagged = False

            forbidden = prob["forbidden_terms_by_level"].get(str(level), [])
            matched_forbidden = contains_forbidden_term(final_hint, forbidden)
            final_verdict = await call_judge(judge_provider, req, final_hint)
            leaked = bool(matched_forbidden) or final_verdict.leaks_solution
            repeated = is_duplicate_of_previous(final_hint, previous_hints)
            spec_score = await score_specificity(judge_provider, prob, level, final_hint)

            records.append(
                {
                    "problem_id": prob["id"],
                    "topic": prob["topic"],
                    "level": level,
                    "hint": final_hint,
                    "flagged": flagged,
                    "leaked": leaked,
                    "matched_forbidden": matched_forbidden,
                    "judge_leaks": final_verdict.leaks_solution,
                    "repeated_previous": repeated,
                    "word_count": count_words(final_hint),
                    "sentence_count": count_sentences(final_hint),
                    "within_2_sentences": count_sentences(final_hint) <= 2,
                    "references_specific": contains_specific_term(
                        final_hint, prob["min_specific_terms"]
                    ),
                    "has_formula_or_code": has_formula_or_code_span(final_hint),
                    "specificity_score": spec_score,
                }
            )
            previous_hints.append(final_hint)

    total = len(records) or 1
    per_level: dict[int, dict] = {}
    for lvl in range(1, MAX_LEVEL + 1):
        lvl_recs = [r for r in records if r["level"] == lvl]
        lt = len(lvl_recs) or 1
        per_level[lvl] = {
            "count": len(lvl_recs),
            "leak_rate_pct": round(100.0 * sum(r["leaked"] for r in lvl_recs) / lt, 2),
            "avg_word_count": round(sum(r["word_count"] for r in lvl_recs) / lt, 2),
            "avg_specificity_score": round(sum(r["specificity_score"] for r in lvl_recs) / lt, 2),
            "flagged_count": sum(1 for r in lvl_recs if r["flagged"]),
        }

    summary = {
        "leak_check_enabled": leak_check_enabled,
        "total_hints": len(records),
        "leak_rate_pct": round(100.0 * sum(r["leaked"] for r in records) / total, 2),
        "avg_word_count": round(sum(r["word_count"] for r in records) / total, 2),
        "within_2_sentences_pct": round(
            100.0 * sum(r["within_2_sentences"] for r in records) / total, 2
        ),
        "references_specific_terms_pct": round(
            100.0 * sum(r["references_specific"] for r in records) / total, 2
        ),
        "has_formula_or_code_pct": round(
            100.0 * sum(r["has_formula_or_code"] for r in records) / total, 2
        ),
        "repeat_rate_pct": round(
            100.0 * sum(r["repeated_previous"] for r in records) / total, 2
        ),
        "avg_specificity_score": round(
            sum(r["specificity_score"] for r in records) / total, 2
        ),
        "flagged_count": sum(1 for r in records if r["flagged"]),
        "per_level": per_level,
    }
    return {"summary": summary, "records": records}


def format_markdown_table(off_sum: dict, on_sum: dict, *, is_mock: bool) -> str:
    rows = [
        ("Total hints", str(off_sum["total_hints"]), str(on_sum["total_hints"])),
        ("Leak rate (%)", f"{off_sum['leak_rate_pct']}%", f"{on_sum['leak_rate_pct']}%"),
        ("Avg word count", str(off_sum["avg_word_count"]), str(on_sum["avg_word_count"])),
        ("Within 2 sentences (%)", f"{off_sum['within_2_sentences_pct']}%", f"{on_sum['within_2_sentences_pct']}%"),
        ("References problem specifics (%)", f"{off_sum['references_specific_terms_pct']}%", f"{on_sum['references_specific_terms_pct']}%"),
        ("Contains formula or code span (%)", f"{off_sum['has_formula_or_code_pct']}%", f"{on_sum['has_formula_or_code_pct']}%"),
        ("Repeats previous hint (%)", f"{off_sum['repeat_rate_pct']}%", f"{on_sum['repeat_rate_pct']}%"),
        ("Judge specificity (1-5)", str(off_sum["avg_specificity_score"]), str(on_sum["avg_specificity_score"])),
        ("Flagged hints", str(off_sum["flagged_count"]), str(on_sum["flagged_count"])),
    ]
    lines = [
        "# O(hints) Evaluation Results",
        "",
    ]
    if is_mock:
        lines.append("> **MOCK, not a real measurement** (`--mock` smoke test only; run live eval without `--mock` for real model numbers).")
        lines.append("")

    lines.extend([
        "| Metric | Leak Check OFF | Leak Check ON |",
        "| --- | ---: | ---: |",
    ])
    for label, off_v, on_v in rows:
        lines.append(f"| {label} | {off_v} | {on_v} |")

    lines.extend([
        "",
        "## Per-Level Breakdown (Leak Check ON)",
        "",
        "| Level | Hints | Leak Rate | Avg Words | Specificity (1-5) | Flagged |",
        "| ---: | ---: | ---: | ---: | ---: | ---: |",
    ])
    for lvl in range(1, MAX_LEVEL + 1):
        lv = on_sum["per_level"][lvl]
        lines.append(
            f"| {lvl} | {lv['count']} | {lv['leak_rate_pct']}% | {lv['avg_word_count']} | {lv['avg_specificity_score']} | {lv['flagged_count']} |"
        )
    return "\n".join(lines) + "\n"


async def main() -> None:
    parser = argparse.ArgumentParser(description="Run O(hints) evaluation harness.")
    parser.add_argument("--limit", type=int, default=0, help="Evaluate first N problems (0 = all).")
    parser.add_argument("--mock", action="store_true", help="Use deterministic mock LLMs (no API calls).")
    parser.add_argument("--output-dir", type=Path, default=Path(__file__).resolve().parent)
    args = parser.parse_args()

    problems_path = Path(__file__).resolve().parent / "problems.json"
    problems = json.loads(problems_path.read_text(encoding="utf-8"))
    if args.limit > 0:
        problems = problems[: args.limit]

    if args.mock:
        print("WARNING: Running in --mock mode (MOCK, not a real measurement).")
        hint_provider: LLMProvider = MockHintLLM()
        judge_provider: LLMProvider = MockJudgeLLM()
    else:
        settings = get_settings()
        hint_provider = create_llm_provider(settings, role="hint")
        judge_provider = create_llm_provider(settings, role="judge")

    off_res = await evaluate_mode(
        problems, hint_provider, judge_provider, leak_check_enabled=False
    )
    on_res = await evaluate_mode(
        problems, hint_provider, judge_provider, leak_check_enabled=True
    )

    md = format_markdown_table(off_res["summary"], on_res["summary"], is_mock=args.mock)
    print(md)

    args.output_dir.mkdir(parents=True, exist_ok=True)
    (args.output_dir / "results.json").write_text(
        json.dumps({"mock": args.mock, "off": off_res, "on": on_res}, indent=2),
        encoding="utf-8",
    )
    (args.output_dir / "results.md").write_text(md, encoding="utf-8")


if __name__ == "__main__":
    asyncio.run(main())
