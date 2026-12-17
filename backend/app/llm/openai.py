from openai import AsyncOpenAI

from app.llm.base import LLMProvider


class OpenAIProvider(LLMProvider):
    """OpenAI provider using the official AsyncOpenAI SDK."""

    def __init__(self, api_key: str, model: str) -> None:
        if not api_key:
            raise ValueError("OPENAI_API_KEY is required when LLM_PROVIDER=openai.")
        self.client = AsyncOpenAI(api_key=api_key)
        self.model = model

    async def generate(
        self,
        system: str,
        user: str,
        temperature: float = 0.4,
        max_tokens: int = 180,
    ) -> str:
        response = await self.client.chat.completions.create(
            model=self.model,
            temperature=temperature,
            max_tokens=max_tokens,
            messages=[
                {"role": "system", "content": system},
                {"role": "user", "content": user},
            ],
        )
        content = response.choices[0].message.content or ""
        return content.strip()
