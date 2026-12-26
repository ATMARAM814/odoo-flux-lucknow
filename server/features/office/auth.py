"""Shared authentication & RBAC helpers matching Team_Integration.md.

User context carries: userId, role, learnerId?, instructorId?.
Roles: admin, staff, instructor, learner, parent, mechanic.
In standalone dev mode, headers X-User-Id / X-User-Role / X-Learner-Id / X-Instructor-Id
(or Bearer dev tokens) resolve the signed-in user context. When mounted in the unified
host app, the shared auth middleware can populate request.state.user.
"""
from __future__ import annotations

from dataclasses import dataclass
from typing import Iterable, Optional

from fastapi import Depends, Header, Request

from .errors import OfficeError

VALID_ROLES = {"admin", "staff", "instructor", "learner", "parent", "mechanic"}


@dataclass(frozen=True)
class UserContext:
    user_id: str
    role: str
    learner_id: Optional[str] = None
    instructor_id: Optional[str] = None
    display_name: str = ""

    @property
    def is_office_staff(self) -> bool:
        return self.role in {"admin", "staff"}

    @property
    def is_admin(self) -> bool:
        return self.role == "admin"


# Seeded demo accounts (synthetic only)
DEMO_USERS: dict[str, UserContext] = {
    "U_ADMIN": UserContext("U_ADMIN", "admin", display_name="Owner / Admin"),
    "U_STAFF": UserContext("U_STAFF", "staff", display_name="Meera (Front Office)"),
    "U_I02": UserContext("U_I02", "instructor", instructor_id="I02", display_name="Vikram (Instructor I02)"),
    "U_L01": UserContext("U_L01", "learner", learner_id="L01", display_name="Rahul Sharma (L01)"),
    "U_L02": UserContext("U_L02", "learner", learner_id="L02", display_name="Priya Nair (L02)"),
    "P01": UserContext("P01", "parent", display_name="Rajesh Sharma (Parent of L01)"),
    "U_MECH": UserContext("U_MECH", "mechanic", display_name="Suresh (Mechanic)"),
}


def get_current_user(
    request: Request,
    x_user_id: Optional[str] = Header(default=None, alias="X-User-Id"),
    x_user_role: Optional[str] = Header(default=None, alias="X-User-Role"),
    x_learner_id: Optional[str] = Header(default=None, alias="X-Learner-Id"),
    x_instructor_id: Optional[str] = Header(default=None, alias="X-Instructor-Id"),
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> UserContext:
    # 1. Host application context (when merged with shared shell)
    state_user = getattr(request.state, "user", None)
    if state_user is not None:
        if isinstance(state_user, UserContext):
            return state_user
        return UserContext(
            user_id=str(getattr(state_user, "user_id", getattr(state_user, "userId", "U_STAFF"))),
            role=str(getattr(state_user, "role", "staff")).lower(),
            learner_id=getattr(state_user, "learner_id", getattr(state_user, "learnerId", None)),
            instructor_id=getattr(state_user, "instructor_id", getattr(state_user, "instructorId", None)),
            display_name=getattr(state_user, "display_name", getattr(state_user, "displayName", "")),
        )

    # 2. Unified FirstGear JWT Bearer token support (preferred for all roles)
    if authorization and authorization.lower().startswith("bearer ") and not authorization.lower().startswith("bearer demo:"):
        raw_token = authorization.split(" ", 1)[1].strip()
        try:
            import jwt
            from app.core.config import settings as core_settings

            payload = jwt.decode(
                raw_token,
                core_settings.jwt_secret,
                algorithms=[core_settings.jwt_algorithm],
            )
            role = str(payload.get("role", "")).lower()
            if role in VALID_ROLES:
                return UserContext(
                    user_id=str(payload.get("sub", "")),
                    role=role,
                    learner_id=payload.get("learnerId") or payload.get("learner_id"),
                    instructor_id=payload.get("instructorId") or payload.get("instructor_id"),
                    display_name=str(payload.get("name", payload.get("email", ""))),
                )
        except Exception:
            raise OfficeError(401, "INVALID_TOKEN", "Session expired or invalid token. Please sign in again.")

    # Dev/test-only header & demo-token fallbacks (strictly disabled in production)
    import os
    is_prod = os.getenv("APP_ENV", "development").strip().lower() == "production"
    if not is_prod:
        if authorization and authorization.lower().startswith("bearer demo:"):
            token_uid = authorization.split("demo:", 1)[1].strip()
            if token_uid in DEMO_USERS:
                return DEMO_USERS[token_uid]

        if x_user_id and x_user_id in DEMO_USERS and not x_user_role:
            return DEMO_USERS[x_user_id]

        if x_user_role:
            role = x_user_role.strip().lower()
            if role not in VALID_ROLES:
                raise OfficeError(403, "INVALID_ROLE", f"Unsupported role: {x_user_role}")
            uid = x_user_id.strip() if x_user_id else f"U_{role.upper()}"
            return UserContext(
                user_id=uid,
                role=role,
                learner_id=x_learner_id.strip() if x_learner_id else None,
                instructor_id=x_instructor_id.strip() if x_instructor_id else None,
                display_name=DEMO_USERS[uid].display_name if uid in DEMO_USERS else uid,
            )

        if x_user_id:
            uid = x_user_id.strip()
            if uid in DEMO_USERS:
                return DEMO_USERS[uid]

    # Reject unauthenticated requests on private endpoints
    raise OfficeError(401, "UNAUTHENTICATED", "Authentication required. Provide valid user context.")


def require_roles(allowed: Iterable[str]):
    allowed_set = {r.lower() for r in allowed}

    def dependency(user: UserContext = Depends(get_current_user)) -> UserContext:
        if user.role not in allowed_set:
            raise OfficeError(
                403,
                "FORBIDDEN",
                f"Role '{user.role}' is not authorized to perform this action.",
            )
        return user

    return dependency
