from fastapi import APIRouter

from app.modules.auth.router import router as auth_router
from app.modules.tenant_modules.router import router as tenant_modules_router
from app.modules.tenants.router import router as tenants_router

api_router = APIRouter()
api_router.include_router(auth_router, prefix="/auth", tags=["authentication"])
api_router.include_router(tenants_router, prefix="/tenants", tags=["tenants"])
api_router.include_router(tenant_modules_router, prefix="/tenants", tags=["tenant modules"])
