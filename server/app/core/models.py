from sqlalchemy import Column, DateTime, String, func

from app.core.database import Base


class User(Base):
    __tablename__ = "core_users"

    id = Column(String(64), primary_key=True, index=True)
    email = Column(String(255), unique=True, nullable=False, index=True)
    name = Column(String(255), nullable=False)
    role = Column(String(32), nullable=False, index=True)
    password_hash = Column(String(255), nullable=False)
    learner_id = Column(String(64), nullable=True, index=True)
    instructor_id = Column(String(64), nullable=True, index=True)
    linked_learner_ids = Column(String(500), nullable=True)  # comma-separated for parents
    phone = Column(String(32), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)

    @property
    def linked_learner_list(self) -> list[str]:
        if not self.linked_learner_ids:
            return []
        return [x.strip() for x in self.linked_learner_ids.split(",") if x.strip()]
