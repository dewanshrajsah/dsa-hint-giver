import logging
from types import SimpleNamespace
from typing import Any

import pytest
from google.genai import errors as genai_errors

from app.llm.base import LLMEmptyResponse
from app.llm.gemini import GeminiProvider


class _FakeModels:
    def __init__(self, outcomes: list[Any]) -> None:
        self._outcomes = list(outcomes)
        self.calls: list[dict[str, Any]] = []

    async def generate_content(self, **kwargs: Any) -> Any:
        self.calls.append(kwargs)
        outcome = self._outcomes[min(len(self.calls) - 1, len(self._outcomes) - 1)]
        if isinstance(outcome, Exception):
            raise outcome
        return outcome


class _FakeClient:
    def __init__(self, outcomes: list[Any]) -> None:
        self.models = _FakeModels(outcomes)
        self.aio = SimpleNamespace(models=self.models)


@pytest.mark.asyncio
async def test_default_request_omits_thinking_config_and_scales_max_tokens(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.delenv("GEMINI_THINKING", raising=False)
    fake = _FakeClient([SimpleNamespace(text="Try tracking seen values in a hash map.")])
    provider = GeminiProvider(
        api_key="test-key",
        model="gemini-3.5-flash-lite",
        client=fake,
    )

    result = await provider.generate(system="sys", user="usr", temperature=0.3, max_tokens=200)

    assert result == "Try tracking seen values in a hash map."
    assert len(fake.models.calls) == 1
    config = fake.models.calls[0]["config"]
    assert config.thinking_config is None
    assert "thinking_config" not in config.model_dump(exclude_none=True)
    assert config.max_output_tokens == 800
    assert config.system_instruction == "sys"
    assert config.temperature == 0.3


@pytest.mark.asyncio
async def test_gemini_thinking_budget_env_sends_thinking_config(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("GEMINI_THINKING", "budget:128")
    fake = _FakeClient([SimpleNamespace(text="Consider sorting intervals first.")])
    provider = GeminiProvider(
        api_key="test-key",
        model="gemini-3.5-flash-lite",
        client=fake,
    )

    await provider.generate(system="sys", user="usr")

    assert len(fake.models.calls) == 1
    config = fake.models.calls[0]["config"]
    assert config.thinking_config is not None
    assert config.thinking_config.thinking_budget == 128


@pytest.mark.asyncio
async def test_gemini_thinking_level_env_sends_thinking_config(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("GEMINI_THINKING", "level:low")
    fake = _FakeClient([SimpleNamespace(text="Check the loop invariant.")])
    provider = GeminiProvider(
        api_key="test-key",
        model="gemini-3.5-flash-lite",
        client=fake,
    )

    await provider.generate(system="sys", user="usr")

    assert len(fake.models.calls) == 1
    config = fake.models.calls[0]["config"]
    assert config.thinking_config is not None
    assert config.thinking_config.thinking_level == "LOW"


@pytest.mark.asyncio
async def test_400_with_thinking_config_retries_once_without_it(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("GEMINI_THINKING", "budget:128")
    err_400 = genai_errors.ClientError(
        400,
        {"error": {"message": "Thinking is not supported", "status": "INVALID_ARGUMENT"}},
    )
    fake = _FakeClient([err_400, SimpleNamespace(text="Use two pointers from both ends.")])
    provider = GeminiProvider(
        api_key="test-key",
        model="gemini-3.5-flash-lite",
        client=fake,
    )

    result = await provider.generate(system="sys", user="usr")

    assert result == "Use two pointers from both ends."
    assert len(fake.models.calls) == 2
    assert fake.models.calls[0]["config"].thinking_config is not None
    assert fake.models.calls[0]["config"].thinking_config.thinking_budget == 128
    assert fake.models.calls[1]["config"].thinking_config is None


@pytest.mark.asyncio
async def test_400_retry_only_happens_once_and_not_when_thinking_off(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    err_400 = genai_errors.ClientError(
        400,
        {"error": {"message": "Bad request", "status": "INVALID_ARGUMENT"}},
    )

    monkeypatch.setenv("GEMINI_THINKING", "budget:64")
    fake_with_thinking = _FakeClient([err_400, err_400])
    provider = GeminiProvider(
        api_key="test-key",
        model="gemini-3.5-flash-lite",
        client=fake_with_thinking,
    )
    with pytest.raises(genai_errors.ClientError):
        await provider.generate(system="sys", user="usr")
    assert len(fake_with_thinking.models.calls) == 2

    monkeypatch.setenv("GEMINI_THINKING", "off")
    fake_without_thinking = _FakeClient([err_400])
    provider_off = GeminiProvider(
        api_key="test-key",
        model="gemini-3.5-flash-lite",
        client=fake_without_thinking,
    )
    with pytest.raises(genai_errors.ClientError):
        await provider_off.generate(system="sys", user="usr")
    assert len(fake_without_thinking.models.calls) == 1


@pytest.mark.asyncio
@pytest.mark.parametrize("bad_text", [None, "", "   \n\t  "])
async def test_empty_or_none_response_raises_llm_empty_response(
    bad_text: str | None,
) -> None:
    fake = _FakeClient([SimpleNamespace(text=bad_text)])
    provider = GeminiProvider(
        api_key="test-key",
        model="gemini-3.5-flash-lite",
        client=fake,
    )

    with pytest.raises(LLMEmptyResponse):
        await provider.generate(system="sys", user="usr")


@pytest.mark.asyncio
async def test_provider_error_logging_omits_prompt_and_code(
    caplog: pytest.LogCaptureFixture,
) -> None:
    err_500 = genai_errors.ServerError(
        500,
        {"error": {"message": "Upstream timeout", "status": "INTERNAL"}},
    )
    fake = _FakeClient([err_500])
    provider = GeminiProvider(
        api_key="test-key",
        model="gemini-3.5-flash-lite",
        client=fake,
    )

    secret_statement = "SECRET_STATEMENT_TEXT"
    secret_code = "def user_secret_solution(): pass"
    with caplog.at_level(logging.ERROR, logger="o_hints.llm.gemini"):
        with pytest.raises(genai_errors.ServerError):
            await provider.generate(system=secret_statement, user=secret_code)

    assert "ServerError" in caplog.text
    assert "Upstream timeout" in caplog.text
    assert secret_statement not in caplog.text
    assert secret_code not in caplog.text
