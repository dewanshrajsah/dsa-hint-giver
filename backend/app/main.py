import json
import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException, Request, status
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from slowapi import Limiter
from slowapi.errors import RateLimitExceeded
from slowapi.util import get_remote_address

from app.cache import HintCache, compute_problem_hash
from app.config import MAX_LEVEL, Settings, get_settings
from app.leakcheck import judge_and_refine_hint, truncate_first_sentence, validate_hint
from app.llm import create_llm_provider
from app.llm.base import LLMProvider
from app.prompts import build_hint_prompts
from app.schemas import HealthResponse, HintRequest, HintResponse


logger = logging.getLogger("o_hints.api")


def _rate_limit_key(request: Request) -> str:
    """Combine clientId (captured by middleware) and client IP for rate limiting."""
    client_id = getattr(request.state, "client_id", None) or "anon"
    return f"{client_id}:{get_remote_address(request)}"


def create_app(
    settings: Settings | None = None,
    llm_provider: LLMProvider | None = None,
    judge_provider: LLMProvider | None = None,
    cache: HintCache | None = None,
) -> FastAPI:
    """Create and configure the FastAPI application."""
    cfg = settings or get_settings()
    hint_cache = cache or HintCache(cfg.sqlite_db_path)
    limiter = Limiter(key_func=_rate_limit_key)

    @asynccontextmanager
    async def lifespan(_app: FastAPI):
        yield
        hint_cache.close()

    app = FastAPI(
        title="O(hints) API",
        version="0.1.0",
        description="Practice-only progressive coding hint backend.",
        lifespan=lifespan,
    )
    app.state.limiter = limiter

    # Lazy provider resolution so health checks and tests work without real API keys at import time.
    provider_holder: dict[str, LLMProvider | None] = {
        "hint": llm_provider,
        "judge": judge_provider,
    }

    def get_hint_provider() -> LLMProvider:
        if provider_holder["hint"] is None:
            provider_holder["hint"] = create_llm_provider(cfg, role="hint")
        return provider_holder["hint"]

    def get_judge_provider() -> LLMProvider:
        if provider_holder["judge"] is None:
            provider_holder["judge"] = create_llm_provider(cfg, role="judge")
        return provider_holder["judge"]

    app.add_middleware(
        CORSMiddleware,
        allow_origins=cfg.parsed_cors_origins(),
        allow_origin_regex=r"^chrome-extension://.*$",
        allow_credentials=False,
        allow_methods=["GET", "POST", "OPTIONS"],
        allow_headers=["*"],
    )

    @app.middleware("http")
    async def extract_client_id_middleware(request: Request, call_next):
        if request.method == "POST" and request.url.path == "/v1/hint":
            body = await request.body()
            if body:
                try:
                    parsed = json.loads(body)
                    if isinstance(parsed, dict) and isinstance(parsed.get("clientId"), str):
                        request.state.client_id = parsed["clientId"][:128]
                except json.JSONDecodeError:
                    pass
        return await call_next(request)

    @app.exception_handler(RateLimitExceeded)
    async def rate_limit_handler(_request: Request, _exc: RateLimitExceeded) -> JSONResponse:
        return JSONResponse(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            content={
                "detail": "You've reached the hint rate limit. Take a short breather and try again later."
            },
        )

    @app.exception_handler(RequestValidationError)
    async def validation_exception_handler(
        _request: Request, exc: RequestValidationError
    ) -> JSONResponse:
        errors = [
            {
                "field": ".".join(str(loc) for loc in err["loc"]),
                "message": err["msg"],
            }
            for err in exc.errors()
        ]
        return JSONResponse(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            content={"detail": "Invalid request payload.", "errors": errors},
        )

    @app.get("/health", response_model=HealthResponse)
    async def health() -> HealthResponse:
        return HealthResponse(status="ok", provider=cfg.llm_provider)

    @app.post("/v1/hint", response_model=HintResponse)
    @limiter.limit(cfg.rate_limit_hourly)
    @limiter.limit(cfg.rate_limit_daily)
    async def generate_hint(request: Request, payload: HintRequest) -> HintResponse:
        use_cache = payload.userCode is None
        problem_hash = compute_problem_hash(
            payload.problem.title, payload.problem.statement
        )

        if use_cache:
            cached = hint_cache.get(problem_hash, payload.level, payload.previousHints)
            if cached is not None:
                return HintResponse(
                    hint=cached.hint,
                    level=payload.level,
                    maxLevel=MAX_LEVEL,
                    cached=True,
                    flagged=cached.flagged,
                )

        try:
            provider = get_hint_provider()
            judge = get_judge_provider()
        except ValueError as exc:
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail=str(exc),
            ) from exc

        system_prompt, user_prompt = build_hint_prompts(payload)
        calls_used = 0
        try:
            raw_hint = await provider.generate(
                system=system_prompt,
                user=user_prompt,
                temperature=0.4,
                max_tokens=200,
            )
            calls_used += 1
            check = validate_hint(raw_hint, previous_hints=payload.previousHints)

            if not check.passed:
                retry_system, retry_user = build_hint_prompts(payload, nudge="shorter")
                retry_raw = await provider.generate(
                    system=retry_system,
                    user=retry_user,
                    temperature=0.4,
                    max_tokens=200,
                )
                calls_used += 1
                check = validate_hint(retry_raw, previous_hints=payload.previousHints)

            if check.passed:
                candidate_hint = check.cleaned_hint
            else:
                candidate_hint = (
                    truncate_first_sentence(check.cleaned_hint or raw_hint)
                    or "Look at the problem constraints to see which brute-force dimension is too large, then ask what quantity you can track instead."
                )

            cleaned_hint, flagged = await judge_and_refine_hint(
                req=payload,
                candidate_hint=candidate_hint,
                det_passed=check.passed,
                hint_provider=provider,
                judge_provider=judge,
                calls_used=calls_used,
            )
        except Exception as exc:
            logger.error("LLM provider error (%s: %s)", type(exc).__name__, str(exc))
            return JSONResponse(
                status_code=status.HTTP_502_BAD_GATEWAY,
                content={"detail": "LLM provider error", "code": "LLM_UNAVAILABLE"},
            )

        if use_cache:
            hint_cache.set(
                problem_hash=problem_hash,
                level=payload.level,
                previous_hints=payload.previousHints,
                hint=cleaned_hint,
                flagged=flagged,
            )

        return HintResponse(
            hint=cleaned_hint,
            level=payload.level,
            maxLevel=MAX_LEVEL,
            cached=False,
            flagged=flagged,
        )

    return app


app = create_app()
