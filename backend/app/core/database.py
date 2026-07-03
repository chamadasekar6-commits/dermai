from sqlalchemy.ext.asyncio import AsyncSession, create_async_engine, async_sessionmaker
from sqlalchemy.orm import DeclarativeBase
from app.core.config import settings

engine = create_async_engine(settings.DATABASE_URL, echo=settings.DEBUG)
AsyncSessionLocal = async_sessionmaker(engine, class_=AsyncSession, expire_on_commit=False)


class Base(DeclarativeBase):
    pass


async def get_db():
    async with AsyncSessionLocal() as session:
        try:
            yield session
        finally:
            await session.close()


async def init_db():
    """Create all tables and seed initial data."""
    from app.models import User, DatasetImage, Treatment, Prediction, TrainingSession  # noqa: import all models
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

    # Seed default admin user and treatment data
    async with AsyncSessionLocal() as session:
        await seed_initial_data(session)


async def seed_initial_data(session: AsyncSession):
    from app.models import User, Treatment
    from app.core.security import get_password_hash
    from sqlalchemy import select

    # Create admin user if not exists
    result = await session.execute(select(User).where(User.email == "admin@dermai.id"))
    if not result.scalar_one_or_none():
        admin = User(
            email="admin@dermai.id",
            full_name="Administrator",
            hashed_password=get_password_hash("admin123"),
            role="admin",
            is_active=True,
        )
        session.add(admin)

    # Seed default treatment knowledge base
    default_treatments = [
        {
            "skin_class": "normal",
            "label": "Normal",
            "main_treatment": "Facial Whitening",
            "alternatives": "Laser Glow",
            "description": "Kulit sehat dan seimbang. Perawatan untuk menjaga dan mencerahkan.",
        },
        {
            "skin_class": "kering",
            "label": "Kering",
            "main_treatment": "Facial Whitening",
            "alternatives": "Laser Glow",
            "description": "Kulit kering memerlukan hidrasi intensif dan perawatan mencerahkan.",
        },
        {
            "skin_class": "berminyak",
            "label": "Berminyak",
            "main_treatment": "Facial Acne",
            "alternatives": "Acne Laser",
            "description": "Kulit berminyak berlebih yang rentan terhadap komedo dan jerawat.",
        },
        {
            "skin_class": "berjerawat",
            "label": "Berjerawat",
            "main_treatment": "Meso Acne",
            "alternatives": "Chemical Peeling",
            "description": "Kulit dengan jerawat aktif yang memerlukan penanganan khusus.",
        },
    ]

    for t_data in default_treatments:
        result = await session.execute(
            select(Treatment).where(Treatment.skin_class == t_data["skin_class"])
        )
        if not result.scalar_one_or_none():
            session.add(Treatment(**t_data))

    await session.commit()
