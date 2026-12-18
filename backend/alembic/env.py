from logging.config import fileConfig

from alembic import context
from sqlalchemy import create_engine, pool

from app.core.config import settings
from app.core.database import Base

# Import every model module here so autogenerate can see its tables.
from app.modules.auth import models as _auth_models  # noqa: F401
from app.modules.kb_settings import models as _kb_settings_models  # noqa: F401
from app.modules.llm_allocations import models as _llm_allocations_models  # noqa: F401
from app.modules.llm_registry import models as _llm_registry_models  # noqa: F401
from app.modules.profile import models as _profile_models  # noqa: F401
from app.modules.stt import models as _stt_models  # noqa: F401
from app.modules.stt_allocations import models as _stt_allocations_models  # noqa: F401
from app.modules.support import models as _support_models  # noqa: F401
from app.modules.telephony import models as _telephony_models  # noqa: F401
from app.modules.tenant_modules import models as _tenant_modules_models  # noqa: F401
from app.modules.tenants import models as _tenants_models  # noqa: F401
from app.modules.tts import models as _tts_models  # noqa: F401
from app.modules.tts_allocations import models as _tts_allocations_models  # noqa: F401

config = context.config
if config.config_file_name is not None:
    fileConfig(config.config_file_name)

target_metadata = Base.metadata


def _url() -> str:
    if not settings.database_url:
        raise RuntimeError("DATABASE_URL is not set in backend/.env")
    return settings.database_url


def run_migrations_offline() -> None:
    context.configure(url=_url(), target_metadata=target_metadata, literal_binds=True, compare_type=True)
    with context.begin_transaction():
        context.run_migrations()


def run_migrations_online() -> None:
    engine = create_engine(_url(), poolclass=pool.NullPool)
    with engine.connect() as connection:
        context.configure(connection=connection, target_metadata=target_metadata, compare_type=True)
        with context.begin_transaction():
            context.run_migrations()


if context.is_offline_mode():
    run_migrations_offline()
else:
    run_migrations_online()
