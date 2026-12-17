from abc import ABC, abstractmethod


class LLMEmptyResponse(RuntimeError):
    """Raised when an LLM provider returns an empty response."""


class LLMProvider(ABC):
    """Abstract interface for LLM text generation providers."""

    @abstractmethod
    async def generate(
        self,
        system: str,
        user: str,
        temperature: float = 0.4,
        max_tokens: int = 180,
    ) -> str:
        """Generate a completion given system and user prompts."""
        raise NotImplementedError
