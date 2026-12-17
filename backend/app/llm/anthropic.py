from anthropic import AsyncAnthropic

from app.llm.base import LLMProvider


class AnthropicProvider(LLMProvider):
    """Anthropic Claude provider using the official AsyncAnthropic SDK."""

    def __init__(self, api_key: str, model: str) -> None:
        if not api_key:
            raise ValueError("ANTHROPIC_API_KEY is required when LLM_PROVIDER=anthropic.")
        self.client = AsyncAnthropic(api_key=api_key)
        self.model = model

    async def generate(
        self,
        system: str,
        user: str,
        temperature: float = 0.4,
        max_tokens: int = 180,
    ) -> str:
        response = await self.client.messages.create(
            model=self.model,
            max_tokens=max_tokens,
            temperature=temperature,
            system=system,
            messages=[{"role": "user", "content": user}],
        )
        parts = [
            block.text
            for block in response.content
            if getattr(block, "type", "") == "text"
        ]
        return "\n".join(parts).strip()
