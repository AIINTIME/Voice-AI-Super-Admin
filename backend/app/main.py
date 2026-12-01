from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.router import api_router
from app.core.audit_context import AuditContextMiddleware
from app.core.config import settings

# Schema is managed by Alembic. Run `alembic upgrade head` before starting the API.
app = FastAPI(
    title="Hi & Hello Super Admin API",
    version="1.0.0",
    docs_url="/docs",
    redoc_url="/redoc",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.frontend_origins,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type"],
)

# Added after CORS, so it is the outer layer: it sets the audit context (request id, IP, browser) and logs refused or failed changes.
app.add_middleware(AuditContextMiddleware)

app.include_router(api_router, prefix="/api")


@app.get("/health", tags=["health"])
def health_check() -> dict[str, str]:
    return {"status": "ok"}
