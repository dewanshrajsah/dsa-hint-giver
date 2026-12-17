from pydantic import BaseModel, Field, model_validator

from app.config import MAX_LEVEL


class ProblemInput(BaseModel):
    """Coding problem metadata and statement extracted from the platform."""

    platform: str = Field(..., min_length=1, max_length=100)
    url: str = Field(..., min_length=1, max_length=2000)
    title: str = Field(..., min_length=1, max_length=300)
    statement: str = Field(..., min_length=1, max_length=8000)
    constraints: str | None = Field(default=None, max_length=4000)
    examples: str | None = Field(default=None, max_length=4000)


class HintRequest(BaseModel):
    """Request payload for POST /v1/hint."""

    problem: ProblemInput
    level: int = Field(..., ge=1, le=MAX_LEVEL)
    previousHints: list[str] = Field(default_factory=list, max_length=MAX_LEVEL - 1)
    userCode: str | None = Field(default=None, max_length=6000)
    clientId: str = Field(..., min_length=1, max_length=128)

    @model_validator(mode="after")
    def validate_previous_hints_count(self) -> "HintRequest":
        if len(self.previousHints) > self.level - 1:
            raise ValueError(
                f"previousHints cannot contain more than level - 1 ({self.level - 1}) items for level {self.level}."
            )
        return self


class HintResponse(BaseModel):
    """Response payload for POST /v1/hint."""

    hint: str
    level: int
    maxLevel: int = MAX_LEVEL
    cached: bool
    flagged: bool


class HealthResponse(BaseModel):
    """Response payload for GET /health."""

    status: str
    provider: str
