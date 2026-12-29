import os

from fastapi import FastAPI, Request, status
from fastapi.responses import JSONResponse, PlainTextResponse
from fastapi.middleware.cors import CORSMiddleware

from core.errors import (
    Conflict, DatabaseUnavailable, DomainError, Forbidden, NotFound, RuleViolation, ServiceUnavailable,
)
from domain.day_log.router import router as day_log_router
from domain.home.router import router as home_router
from domain.launch.router import router as launch_router
from domain.remark.router import router as remark_router
from domain.repair.router import router as repair_router
from domain.winch.router import router as winch_router
from domain.reset.router import router as reset_router
from domain.user.router import router as user_router

NO_STORE = {"Cache-Control": "no-store"}


async def db_unavailable_handler(request: Request, exc: Exception):
    return JSONResponse(
        status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
        content={"detail": "Database temporarily unavailable; retry shortly."},
        headers={"Retry-After": "5"},
    )


DOMAIN_ERROR_STATUS = {
    NotFound: status.HTTP_404_NOT_FOUND,
    Forbidden: status.HTTP_403_FORBIDDEN,
    RuleViolation: status.HTTP_400_BAD_REQUEST,
    Conflict: status.HTTP_409_CONFLICT,
    ServiceUnavailable: status.HTTP_503_SERVICE_UNAVAILABLE,
}


async def domain_error_handler(request: Request, exc: DomainError):
    return JSONResponse(
        status_code=DOMAIN_ERROR_STATUS[type(exc)],
        content={"detail": str(exc)},
    )


async def bug_handler(request: Request, exc: Exception):
    """The usual answer to a bug, but not cached. It is sent after the middleware, so sets this itself."""
    return PlainTextResponse("Internal Server Error", status_code=500, headers=NO_STORE)


is_production = os.getenv("ENVIRONMENT", "local") == "production"
app = FastAPI(
    title="Winch Log API",
    docs_url=None if is_production else "/docs",
    redoc_url=None if is_production else "/redoc",
    openapi_url=None if is_production else "/openapi.json",
)

origins = [
    "http://localhost:5173",
    "http://127.0.0.1:5173",
]
configured_origins = os.getenv("CORS_ALLOWED_ORIGINS")
if configured_origins:
    origins = [origin.strip() for origin in configured_origins.split(",") if origin.strip()]

app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_origin_regex=None,
    allow_credentials=True,
    allow_methods=["GET", "POST", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type", "Accept"],
)


@app.middleware("http")
async def accept_api_prefix(request: Request, call_next):
    """Firebase Hosting forwards /api/home as it is, so every path also works with /api in front."""
    if request.scope["path"].startswith("/api/"):
        request.scope["root_path"] = "/api"  # the part of the path that routes leave out
    return await call_next(request)


@app.middleware("http")
async def forbid_caching(request: Request, call_next):
    """Firebase Hosting has a shared cache in front of the API, and phones have their own."""
    response = await call_next(request)
    response.headers.update(NO_STORE)
    return response


app.add_exception_handler(DatabaseUnavailable, db_unavailable_handler)
app.add_exception_handler(DomainError, domain_error_handler)
app.add_exception_handler(Exception, bug_handler)


@app.get("/health", tags=["meta"])
async def health():
    """Says the API is running. Anyone can call it, so it does not use the database."""
    return {"status": "ok"}

app.include_router(day_log_router)
app.include_router(home_router)
app.include_router(launch_router)
app.include_router(remark_router)
app.include_router(repair_router)
app.include_router(winch_router)
app.include_router(reset_router)
app.include_router(user_router)
