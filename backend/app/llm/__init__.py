from typing import Literal

from app.config import Settings
from app.llm.anthropic import AnthropicProvider
from app.llm.base import LLMProvider
from app.llm.gemini import GeminiProvider
from app.llm.openai import OpenAIProvider


def create_llm_provider(
    settings: Settings,
    role: Literal["hint", "judge"] = "hint",
) -> LLMProvider:
    """Instantiate the configured LLM provider for hint generation or judging."""
    model = (
        settings.resolved_hint_model()
        if role == "hint"
        else settings.resolved_judge_model()
    )

    if settings.llm_provider == "gemini":
        return GeminiProvider(
            api_key=settings.gemini_api_key,
            model=model,
            thinking=settings.gemini_thinking,
        )
    if settings.llm_provider == "anthropic":
        return AnthropicProvider(api_key=settings.anthropic_api_key, model=model)
    if settings.llm_provider == "openai":
        return OpenAIProvider(api_key=settings.openai_api_key, model=model)

    raise ValueError(f"Unsupported LLM_PROVIDER: {settings.llm_provider}")
