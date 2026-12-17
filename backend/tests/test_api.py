from fastapi.testclient import TestClient

from app.cache import HintCache
from app.config import Settings
from app.llm.base import LLMProvider
from app.main import create_app


class FakeLLM(LLMProvider):
    """Deterministic fake LLM for testing."""

    def __init__(self, responses: list[str] | None = None) -> None:
        self.responses = responses or [
            "Since n ≤ 10⁵, an O(n²) pair scan is too slow; what can you store as you iterate?"
        ]
        self.calls: int = 0
        self.last_kwargs: dict = {}

    async def generate(
        self,
        system: str,
        user: str,
        temperature: float = 0.4,
        max_tokens: int = 180,
    ) -> str:
        idx = min(self.calls, len(self.responses) - 1)
        self.calls += 1
        self.last_kwargs = {"temperature": temperature, "max_tokens": max_tokens, "user": user}
        return self.responses[idx]


def _sample_payload(**overrides) -> dict:
    base = {
        "problem": {
            "platform": "leetcode",
            "url": "https://leetcode.com/problems/two-sum/",
            "title": "Two Sum",
            "statement": "Given an array of integers nums and an integer target, return indices of the two numbers.",
            "constraints": "2 <= nums.length <= 10^4",
            "examples": "nums = [2,7,11,15], target = 9 -> [0,1]",
        },
        "level": 1,
        "previousHints": [],
        "userCode": None,
        "clientId": "test-client-1",
    }
    base.update(overrides)
    return base


def _make_client(
    fake_llm: FakeLLM | None = None,
    fake_judge: FakeLLM | None = None,
    hourly_limit: str = "30/hour",
    daily_limit: str = "200/day",
) -> tuple[TestClient, FakeLLM]:
    llm = fake_llm or FakeLLM()
    judge = fake_judge or FakeLLM(
        ['{"leaks_solution": false, "too_vague": false, "reason": "ok"}']
    )
    settings = Settings(
        llm_provider="gemini",
        sqlite_db_path=":memory:",
        rate_limit_hourly=hourly_limit,
        rate_limit_daily=daily_limit,
        cors_origins="http://localhost:5173",
    )
    app = create_app(
        settings=settings,
        llm_provider=llm,
        judge_provider=judge,
        cache=HintCache(":memory:"),
    )
    return TestClient(app), llm


def test_health_endpoint() -> None:
    client, _ = _make_client()
    resp = client.get("/health")
    assert resp.status_code == 200
    assert resp.json() == {"status": "ok", "provider": "gemini"}


def test_hint_cache_miss_then_hit() -> None:
    client, llm = _make_client()
    payload = _sample_payload()

    r1 = client.post("/v1/hint", json=payload)
    assert r1.status_code == 200
    data1 = r1.json()
    assert data1["cached"] is False
    assert data1["level"] == 1
    assert data1["maxLevel"] == 7
    assert data1["flagged"] is False
    assert llm.calls == 1

    # Second identical request hits cache
    r2 = client.post("/v1/hint", json=payload)
    assert r2.status_code == 200
    data2 = r2.json()
    assert data2["cached"] is True
    assert data2["hint"] == data1["hint"]
    assert llm.calls == 1


def test_hint_skips_cache_when_user_code_present() -> None:
    client, llm = _make_client(
        FakeLLM(["Hint without code", "Hint tailored to your loop"])
    )
    r1 = client.post("/v1/hint", json=_sample_payload())
    assert r1.status_code == 200
    assert r1.json()["cached"] is False
    assert llm.calls == 1

    r2 = client.post(
        "/v1/hint",
        json=_sample_payload(userCode="for i in range(len(nums)): pass"),
    )
    assert r2.status_code == 200
    assert r2.json()["cached"] is False
    assert r2.json()["hint"] == "Hint tailored to your loop"
    assert llm.calls == 2


def test_hint_cache_requires_matching_previous_hints_chain() -> None:
    client, llm = _make_client(
        FakeLLM(["Level 1 hint", "Level 2 hint A", "Level 2 hint B"])
    )
    r1 = client.post("/v1/hint", json=_sample_payload(level=1))
    h1 = r1.json()["hint"]

    r2 = client.post(
        "/v1/hint",
        json=_sample_payload(level=2, previousHints=[h1]),
    )
    assert r2.status_code == 200
    assert r2.json()["cached"] is False

    # Same chain hits cache
    r2_hit = client.post(
        "/v1/hint",
        json=_sample_payload(level=2, previousHints=[h1]),
    )
    assert r2_hit.json()["cached"] is True

    # Different previousHints misses cache
    r2_miss = client.post(
        "/v1/hint",
        json=_sample_payload(level=2, previousHints=["Something else"]),
    )
    assert r2_miss.json()["cached"] is False
    assert llm.calls == 3


def test_validation_errors_return_clear_422() -> None:
    client, _ = _make_client()

    # statement > 8000
    bad_stmt = _sample_payload()
    bad_stmt["problem"]["statement"] = "x" * 8001
    r1 = client.post("/v1/hint", json=bad_stmt)
    assert r1.status_code == 422
    assert "errors" in r1.json()

    # previousHints with 7 items (> MAX_LEVEL - 1)
    bad_prev = _sample_payload(level=7, previousHints=["a", "b", "c", "d", "e", "f", "g"])
    r2 = client.post("/v1/hint", json=bad_prev)
    assert r2.status_code == 422

    # previousHints > level - 1
    bad_prev_for_level = _sample_payload(level=2, previousHints=["a", "b"])
    r2b = client.post("/v1/hint", json=bad_prev_for_level)
    assert r2b.status_code == 422

    # userCode > 6000
    bad_code = _sample_payload(userCode="c" * 6001)
    r3 = client.post("/v1/hint", json=bad_code)
    assert r3.status_code == 422

    # level out of 1-7 (level 8 rejected)
    bad_level = _sample_payload(level=8)
    r4 = client.post("/v1/hint", json=bad_level)
    assert r4.status_code == 422


def test_level_7_accepted_with_max_level_7() -> None:
    client, _ = _make_client()
    payload = _sample_payload(
        level=7,
        previousHints=["h1", "h2", "h3", "h4", "h5", "h6"],
    )
    resp = client.post("/v1/hint", json=payload)
    assert resp.status_code == 200
    data = resp.json()
    assert data["level"] == 7
    assert data["maxLevel"] == 7


def test_provider_exception_returns_502_llm_unavailable() -> None:
    class RaisingLLM(FakeLLM):
        async def generate(self, system: str, user: str, temperature: float = 0.4, max_tokens: int = 200) -> str:
            raise RuntimeError("404 model not found")

    client, _ = _make_client(fake_llm=RaisingLLM())
    resp = client.post("/v1/hint", json=_sample_payload(level=1))
    assert resp.status_code == 502
    assert resp.json() == {"detail": "LLM provider error", "code": "LLM_UNAVAILABLE"}


def test_rate_limit_enforced_per_client_and_ip() -> None:
    client, _ = _make_client(hourly_limit="2/hour", daily_limit="10/day")

    assert client.post("/v1/hint", json=_sample_payload(clientId="user-a")).status_code == 200
    assert client.post("/v1/hint", json=_sample_payload(clientId="user-a")).status_code == 200

    limited = client.post("/v1/hint", json=_sample_payload(clientId="user-a"))
    assert limited.status_code == 429
    assert "rate limit" in limited.json()["detail"].lower()

    # Different clientId is not blocked
    other = client.post("/v1/hint", json=_sample_payload(clientId="user-b"))
    assert other.status_code == 200


def test_cors_allows_chrome_extension_origin() -> None:
    client, _ = _make_client()
    resp = client.options(
        "/v1/hint",
        headers={
            "Origin": "chrome-extension://abcdefghijklmnop",
            "Access-Control-Request-Method": "POST",
        },
    )
    assert resp.status_code == 200
    assert (
        resp.headers.get("access-control-allow-origin")
        == "chrome-extension://abcdefghijklmnop"
    )


def test_hint_regenerates_once_on_postcheck_failure_and_uses_params() -> None:
    too_long = "Sentence one. Sentence two. Sentence three."
    good = "With n ≤ 10⁴, what complements each element as you scan once?"
    client, llm = _make_client(FakeLLM([too_long, good]))

    resp = client.post("/v1/hint", json=_sample_payload())
    assert resp.status_code == 200
    data = resp.json()
    assert llm.calls == 2
    assert data["hint"] == good
    assert data["flagged"] is False
    assert llm.last_kwargs["temperature"] == 0.4
    assert llm.last_kwargs["max_tokens"] == 200
    assert "Make it shorter: one sentence, under 35 words." in llm.last_kwargs["user"]


def test_hint_flags_if_retry_also_fails_postchecks() -> None:
    too_long = "One. Two. Three."
    client, llm = _make_client(FakeLLM([too_long, too_long]))

    resp = client.post("/v1/hint", json=_sample_payload())
    assert resp.status_code == 200
    data = resp.json()
    assert llm.calls == 2
    assert data["flagged"] is True


def test_judge_rewrites_leaking_hint_and_falls_back_if_still_leaking() -> None:
    hint_llm = FakeLLM([
        "Use a hash map to store num -> index and look up target - num.",
        "Still says hash map and target - num.",
        "Since n ≤ 10⁴, avoid O(n²) pair checks by tracking seen values.",
    ])
    judge_llm = FakeLLM([
        '{"leaks_solution": true, "too_vague": false, "reason": "names data structure and formula"}',
        '{"leaks_solution": true, "too_vague": false, "reason": "still too specific"}',
    ])
    client, _ = _make_client(fake_llm=hint_llm, fake_judge=judge_llm)

    resp = client.post("/v1/hint", json=_sample_payload(level=4))
    assert resp.status_code == 200
    data = resp.json()
    assert data["flagged"] is True
    assert "n ≤ 10⁴" in data["hint"]
    assert hint_llm.calls == 3
    assert judge_llm.calls == 2
    assert hint_llm.calls + judge_llm.calls <= 5


def test_max_5_llm_calls_enforced_in_worst_case() -> None:
    # Deterministic retry (2 hint calls) + judge1 (1) + rewrite (1) + judge2 (1) = 5 calls max;
    # fallback level-1 regeneration must NOT run as a 6th call.
    hint_llm = FakeLLM([
        "Sentence one. Sentence two. Sentence three.",  # fails det check
        "Use a hash map to store num -> index and look up target - num.",  # passes det check
        "Still leaks.",  # rewrite
        "Should never be called!",
    ])
    judge_llm = FakeLLM([
        '{"leaks_solution": true, "too_vague": false, "reason": "leaks"}',
        '{"leaks_solution": true, "too_vague": false, "reason": "still leaks"}',
    ])
    client, _ = _make_client(fake_llm=hint_llm, fake_judge=judge_llm)

    resp = client.post("/v1/hint", json=_sample_payload(level=4))
    assert resp.status_code == 200
    assert resp.json()["flagged"] is True
    assert hint_llm.calls + judge_llm.calls == 5


def test_judge_regenerates_too_vague_hint() -> None:
    hint_llm = FakeLLM([
        "Think about using a good data structure.",
        "With n ≤ 10⁴, can you look up the complement of each number in O(1) average time?",
    ])
    judge_llm = FakeLLM([
        '{"leaks_solution": false, "too_vague": true, "reason": "no problem specifics"}',
    ])
    client, _ = _make_client(fake_llm=hint_llm, fake_judge=judge_llm)

    resp = client.post("/v1/hint", json=_sample_payload(level=1))
    assert resp.status_code == 200
    data = resp.json()
    assert data["flagged"] is False
    assert "n ≤ 10⁴" in data["hint"]
    assert hint_llm.calls == 2
