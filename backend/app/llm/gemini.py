import logging
import os
from typing import Any

from google import genai
from google.genai import types

from app.llm.base import LLMEmptyResponse, LLMProvider

logger = logging.getLogger("o_hints.llm.gemini")


def parse_thinking_config(spec: str) -> types.ThinkingConfig | None:
    """Parse GEMINI_THINKING ('off', 'budget:<int>', or 'level:<name>') into a ThinkingConfig."""
    normalized = (spec or "off").strip()
    if not normalized or normalized.lower() == "off":
        return None

    lowered = normalized.lower()
    if lowered.startswith("budget:"):
        raw_budget = normalized.split(":", 1)[1].strip()
        try:
            budget = int(raw_budget)
        except ValueError as exc:
            raise ValueError(f"Invalid GEMINI_THINKING budget: {spec!r}") from exc
        return types.ThinkingConfig(thinking_budget=budget)

    if lowered.startswith("level:"):
        level = normalized.split(":", 1)[1].strip()
        if not level:
            raise ValueError(f"Invalid GEMINI_THINKING level: {spec!r}")
        if "thinking_level" in getattr(types.ThinkingConfig, "model_fields", {}):
            return types.ThinkingConfig(thinking_level=level)
        logger.warning(
            "GEMINI_THINKING=%r ignored because installed google-genai SDK does not support thinking_level.",
            spec,
        )
        return None

    raise ValueError(
        f"Unsupported GEMINI_THINKING value: {spec!r}. "
        "Expected 'off', 'budget:<int>', or 'level:<name>'."
    )


def _is_bad_request_error(exc: Exception) -> bool:
    """Return True if the provider exception represents an HTTP 400 error."""
    code = getattr(exc, "code", None)
    if code is None:
        code = getattr(exc, "status_code", None)
    return code == 400


def _build_config(
    system: str,
    temperature: float,
    max_output_tokens: int,
    thinking_config: types.ThinkingConfig | None,
) -> types.GenerateContentConfig:
    """Build GenerateContentConfig, omitting thinking_config when None."""
    kwargs: dict[str, Any] = {
        "system_instruction": system,
        "temperature": temperature,
        "max_output_tokens": max_output_tokens,
    }
    if thinking_config is not None:
        kwargs["thinking_config"] = thinking_config
    return types.GenerateContentConfig(**kwargs)


class GeminiProvider(LLMProvider):
    """Google Gemini provider using the google-genai SDK."""

    def __init__(
        self,
        api_key: str,
        model: str,
        thinking: str | None = None,
        client: Any | None = None,
    ) -> None:
        if client is None and not api_key:
            raise ValueError("GEMINI_API_KEY is required when LLM_PROVIDER=gemini.")
        self.client = client if client is not None else genai.Client(api_key=api_key)
        self.model = model
        thinking_spec = (
            thinking if thinking is not None else os.getenv("GEMINI_THINKING", "off")
        )
        self.thinking_config = parse_thinking_config(thinking_spec)

    async def generate(
        self,
        system: str,
        user: str,
        temperature: float = 0.4,
        max_tokens: int = 200,
    ) -> str:
        # Hidden reasoning can consume output tokens; 4x headroom keeps short
        # hints intact while prompt and post-checks enforce the 45-word limit.
        max_output_tokens = max_tokens * 4
        config = _build_config(
            system=system,
            temperature=temperature,
            max_output_tokens=max_output_tokens,
            thinking_config=self.thinking_config,
        )

        try:
            response = await self.client.aio.models.generate_content(
                model=self.model,
                contents=user,
                config=config,
            )
        except Exception as exc:
            if self.thinking_config is not None and _is_bad_request_error(exc):
                logger.warning(
                    "Gemini 400 with thinking_config; retrying without it (%s: %s)",
                    type(exc).__name__,
                    str(exc),
                )
                retry_config = _build_config(
                    system=system,
                    temperature=temperature,
                    max_output_tokens=max_output_tokens,
                    thinking_config=None,
                )
                try:
                    response = await self.client.aio.models.generate_content(
                        model=self.model,
                        contents=user,
                        config=retry_config,
                    )
                except Exception as retry_exc:
                    logger.error(
                        "Gemini provider error (%s: %s)",
                        type(retry_exc).__name__,
                        str(retry_exc),
                    )
                    raise
            else:
                logger.error(
                    "Gemini provider error (%s: %s)",
                    type(exc).__name__,
                    str(exc),
                )
                raise

        text = (response.text or "").strip()
        if not text:
            raise LLMEmptyResponse(
                f"Gemini model {self.model!r} returned an empty response."
            )
        return text
