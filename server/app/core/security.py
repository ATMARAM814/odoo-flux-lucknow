import hashlib
import hmac
import secrets
from datetime import datetime, timedelta, timezone
from typing import Callable

import jwt
from fastapi import Depends
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.database import get_db
from app.core.errors import AppError
from app.core.models import User
from app.core.schemas import CamelModel

bearer_scheme = HTTPBearer(auto_error=False)

ROLES = ("admin", "staff", "instructor", "learner", "parent", "mechanic")


def hash_password(password: str) -> str:
    salt = secrets.token_hex(16)
    dk = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt.encode("utf-8"), 120_000)
    return f"pbkdf2_sha256$120000${salt}${dk.hex()}"


def verify_password(password: str, stored_hash: str) -> bool:
    try:
        scheme, iterations_s, salt, expected_hex = stored_hash.split("$", 3)
        if scheme != "pbkdf2_sha256":
            return False
        dk = hashlib.pbkdf2_hmac(
            "sha256",
            password.encode("utf-8"),
            salt.encode("utf-8"),
            int(iterations_s),
        )
        return hmac.compare_digest(dk.hex(), expected_hex)
    except Exception:
        return False


class CurrentUser(CamelModel):
    user_id: str
    email: str
    name: str
    role: str
    learner_id: str | None = None
    instructor_id: str | None = None
    linked_learner_ids: list[str] = []

    @property
    def userId(self) -> str:
        return self.user_id

    @property
    def learnerId(self) -> str | None:
        return self.learner_id

    @property
    def instructorId(self) -> str | None:
        return self.instructor_id

<<<<<<< HEAD
    @property
    def linkedLearnerIds(self) -> list[str]:
        return self.linked_learner_ids
=======
>>>>>>> fa16251 (Add complete Student Portal, JWT bridge, auto trial account provisioning, and Office/Operations fixes)

def create_access_token(user: User) -> str:
    expire = datetime.now(timezone.utc) + timedelta(minutes=settings.jwt_expires_minutes)
    payload = {
        "sub": user.id,
        "email": user.email,
        "name": user.name,
        "role": user.role,
        "learnerId": user.learner_id,
        "instructorId": user.instructor_id,
        "linkedLearnerIds": user.linked_learner_list,
        "exp": expire,
    }
    return jwt.encode(payload, settings.jwt_secret, algorithm=settings.jwt_algorithm)


def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> CurrentUser:
    if not credentials or not credentials.credentials:
        raise AppError(401, "UNAUTHORIZED", "Authentication token is required")
    try:
        payload = jwt.decode(
            credentials.credentials,
            settings.jwt_secret,
            algorithms=[settings.jwt_algorithm],
        )
    except jwt.PyJWTError:
        raise AppError(401, "INVALID_TOKEN", "Invalid or expired authentication token")

    user_id = payload.get("sub")
    if not user_id:
        raise AppError(401, "INVALID_TOKEN", "Token missing subject")

    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise AppError(401, "USER_NOT_FOUND", "Authenticated user no longer exists")

    return CurrentUser(
        user_id=user.id,
        email=user.email,
        name=user.name,
        role=user.role,
        learner_id=user.learner_id,
        instructor_id=user.instructor_id,
        linked_learner_ids=user.linked_learner_list,
    )


def require_roles(*allowed_roles: str) -> Callable:
    def _dep(user: CurrentUser = Depends(get_current_user)) -> CurrentUser:
        if user.role not in allowed_roles:
            raise AppError(
                403,
                "FORBIDDEN",
                f"Role '{user.role}' is not permitted to perform this action",
            )
        return user

    return _dep


def can_access_learner(user: CurrentUser, learner_id: str) -> bool:
    if user.role in ("admin", "staff", "instructor"):
        return True
    if user.role == "learner" and user.learner_id == learner_id:
        return True
    if user.role == "parent" and learner_id in user.linked_learner_ids:
        return True
    return False
