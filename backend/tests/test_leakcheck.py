from app.leakcheck import (
    count_sentences,
    count_words,
    parse_judge_verdict,
    strip_code_fences,
    validate_hint,
)


def test_strip_code_fences_removes_blocks_and_markers() -> None:
    raw = "Think about prefix sums.\n```python\npref[i] = pref[i-1] + a[i]\n```\nWhat happens when n ≤ 10⁵?"
    cleaned = strip_code_fences(raw)
    assert "```" not in cleaned
    assert "pref[i]" not in cleaned
    assert "Think about prefix sums." in cleaned

    tilde = "First line.\n~~~\nint x = 1;\n~~~\nSecond line."
    cleaned_tilde = strip_code_fences(tilde)
    assert "~~~" not in cleaned_tilde
    assert "int x = 1;" not in cleaned_tilde


def test_formula_bearing_hints_pass() -> None:
    hint = "Precompute `L[i]` = length of the longest arithmetic subarray ending at i."
    res = validate_hint(hint)
    assert res.passed is True
    assert res.reasons == []

    hint2 = "Notice that `2d = nums[i+1] − nums[i−1]` and `n` ≤ 10⁵ rules out quadratic pairs."
    assert validate_hint(hint2).passed is True


def test_backtick_span_rules() -> None:
    # 60-character backtick span fails (> 40 chars)
    long_span = f"Compute `{'x' * 60}` for each element."
    res_long = validate_hint(long_span)
    assert res_long.passed is False
    assert "invalid_backtick_span" in res_long.reasons

    # Loop/statement syntax inside backticks fails
    loop_span = "Try `for (int i = 0; i < n; i++)` over the array."
    res_loop = validate_hint(loop_span)
    assert res_loop.passed is False
    assert "invalid_backtick_span" in res_loop.reasons

    # Unbalanced backticks fail
    odd_ticks = "Check `L[i] for each index."
    assert validate_hint(odd_ticks).passed is False


def test_fenced_code_fails_with_had_fence() -> None:
    raw = "Consider this:\n```python\nans = 0\n```\nThen return the max."
    res = validate_hint(raw)
    assert res.passed is False
    assert "had_fence" in res.reasons


def test_sentence_and_word_limits() -> None:
    three_sentences = "First observation here. Second observation here. Third sentence too."
    assert count_sentences(three_sentences) == 3
    res = validate_hint(three_sentences)
    assert res.passed is False
    assert "too_many_sentences" in res.reasons

    # Periods inside backtick spans do not add sentences; semicolons are clauses
    span_periods = "Use `a.b.c` here; also check `x.y` there. Does `n` ≤ 10⁵ hold?"
    assert count_sentences(span_periods) == 2
    assert validate_hint(span_periods).passed is True

    # Word count: outside words + 1 per span; > 60 fails
    long_hint = " ".join(["word"] * 59) + " `a b c d e` `f g`."
    assert count_words(long_hint) == 61
    res_words = validate_hint(long_hint)
    assert res_words.passed is False
    assert "too_many_words" in res_words.reasons


def test_latex_leading_labels_and_duplicates_fail() -> None:
    assert "latex_marker" in validate_hint("Use $\\frac{n}{2}$ elements.").reasons
    assert "latex_marker" in validate_hint("Note \\(n \\le 10^5\\) here.").reasons

    assert "leading_label_or_markup" in validate_hint("Hint 3: Track the minimum.").reasons
    assert "leading_label_or_markup" in validate_hint("# Track the minimum.").reasons
    assert "leading_label_or_markup" in validate_hint("- Track the minimum.").reasons

    prev = ["With n up to 10⁴, aim for O(n) by tracking seen values."]
    dup = "With n up to 10⁴, aim for O(n) by tracking seen values!"
    res_dup = validate_hint(dup, previous_hints=prev)
    assert res_dup.passed is False
    assert "duplicate_hint" in res_dup.reasons


def test_parse_judge_verdict_handles_fences_and_fails_closed() -> None:
    fenced = '```json\n{"leaks_solution": false, "too_vague": true, "reason": "generic"}\n```'
    v1 = parse_judge_verdict(fenced)
    assert v1.leaks_solution is False
    assert v1.too_vague is True
    assert v1.reason == "generic"

    # Malformed JSON must fail-closed (treat as leaking)
    v2 = parse_judge_verdict("not valid json at all")
    assert v2.leaks_solution is True
    assert "judge_parse_error" in v2.reason
