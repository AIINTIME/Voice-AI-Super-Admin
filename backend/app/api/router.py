from fastapi import APIRouter

from app.modules.audit.router import router as audit_router
from app.modules.auth.router import router as auth_router
from app.modules.kb_settings.router import router as kb_settings_router
from app.modules.llm_allocations.router import router as llm_allocations_router
from app.modules.llm_registry.router import router as llm_registry_router
from app.modules.profile.router import router as profile_router
from app.modules.stt.router import router as stt_router
from app.modules.stt_allocations.router import router as stt_allocations_router
from app.modules.support.router import router as support_router
from app.modules.telephony.router import router as telephony_router
from app.modules.phone_numbers.router import router as phone_numbers_router
from app.modules.tenant_config.router import router as tenant_config_router
from app.modules.tenant_telephony.router import router as tenant_telephony_router
from app.modules.tenant_modules.router import router as tenant_modules_router
from app.modules.tenants.router import router as tenants_router
from app.modules.tts.router import router as tts_router
from app.modules.tts_allocations.router import router as tts_allocations_router
from app.modules.ui_preferences.router import router as ui_preferences_router

api_router = APIRouter()
api_router.include_router(auth_router, prefix="/auth", tags=["authentication"])
api_router.include_router(tenants_router, prefix="/tenants", tags=["tenants"])
api_router.include_router(tenant_modules_router, prefix="/tenants", tags=["tenant modules"])
api_router.include_router(kb_settings_router, prefix="/tenants", tags=["knowledge base settings"])
api_router.include_router(tenant_config_router, prefix="/tenants", tags=["agent config"])
api_router.include_router(tenant_telephony_router, prefix="/tenants", tags=["tenant telephony"])
api_router.include_router(llm_registry_router, prefix="/llm", tags=["llm registry"])
api_router.include_router(llm_allocations_router, tags=["llm allocations"])
api_router.include_router(stt_router, prefix="/stt", tags=["stt registry"])
api_router.include_router(stt_allocations_router, tags=["stt allocations"])
api_router.include_router(tts_router, prefix="/tts", tags=["tts registry"])
api_router.include_router(tts_allocations_router, tags=["tts allocations"])
api_router.include_router(telephony_router, prefix="/telephony", tags=["telephony providers"])
api_router.include_router(phone_numbers_router, prefix="/phone-numbers", tags=["phone numbers"])
api_router.include_router(support_router, prefix="/support", tags=["support tickets"])
api_router.include_router(audit_router, prefix="/audit-logs", tags=["audit log"])
api_router.include_router(profile_router, prefix="/profile", tags=["profile"])
api_router.include_router(ui_preferences_router, prefix="/preferences", tags=["screen settings"])
