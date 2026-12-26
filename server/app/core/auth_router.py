import uuid

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.errors import AppError
from app.core.models import User
from app.core.schemas import CamelModel
from app.core.security import (
    CurrentUser,
    create_access_token,
    get_current_user,
    hash_password,
    verify_password,
)

router = APIRouter(prefix="/auth", tags=["auth"])

SELF_REGISTER_ROLES = ("learner", "parent")


class LoginRequest(CamelModel):
    email: str
    password: str


class RegisterRequest(CamelModel):
    name: str
    email: str
    password: str
    phone: str | None = None
    role: str = "learner"


class LoginResponse(CamelModel):
    access_token: str
    token_type: str = "bearer"
    user: CurrentUser


class DemoAccountInfo(CamelModel):
    email: str
    name: str
    role: str
    learner_id: str | None = None
    instructor_id: str | None = None


@router.post("/login", response_model=LoginResponse)
def login(payload: LoginRequest, db: Session = Depends(get_db)):
    user = db.query(User).filter(User.email == payload.email.strip().lower()).first()
    if not user or not verify_password(payload.password, user.password_hash):
        raise AppError(401, "INVALID_CREDENTIALS", "Invalid email or password")

    token = create_access_token(user)
    return LoginResponse(
        access_token=token,
        user=CurrentUser(
            user_id=user.id,
            email=user.email,
            name=user.name,
            role=user.role,
            learner_id=user.learner_id,
            instructor_id=user.instructor_id,
            linked_learner_ids=user.linked_learner_list,
        ),
    )


@router.post("/register", response_model=LoginResponse, status_code=201)
def register(payload: RegisterRequest, db: Session = Depends(get_db)):
    name = payload.name.strip()
    email = payload.email.strip().lower()
    role = payload.role.strip().lower()

    if len(name) < 2:
        raise AppError(422, "INVALID_NAME", "Full name must be at least 2 characters")
    if "@" not in email or "." not in email:
        raise AppError(422, "INVALID_EMAIL", "Please enter a valid email address")
    if len(payload.password) < 6:
        raise AppError(422, "WEAK_PASSWORD", "Password must be at least 6 characters")
    if role not in SELF_REGISTER_ROLES:
        raise AppError(403, "ROLE_NOT_ALLOWED", "Self-registration is available for Student and Parent accounts only")

    if db.query(User).filter(User.email == email).first():
        raise AppError(409, "EMAIL_EXISTS", "An account with this email already exists")

    uid = f"U-{uuid.uuid4().hex[:8].upper()}"
    learner_id = f"L-{uuid.uuid4().hex[:6].upper()}" if role == "learner" else None
    user = User(
        id=uid,
        email=email,
        name=name,
        role=role,
        password_hash=hash_password(payload.password),
        phone=payload.phone.strip() if payload.phone else None,
        learner_id=learner_id,
        instructor_id=None,
        linked_learner_ids=None,
    )
    db.add(user)
    db.commit()
    db.refresh(user)

    token = create_access_token(user)
    return LoginResponse(
        access_token=token,
        user=CurrentUser(
            user_id=user.id,
            email=user.email,
            name=user.name,
            role=user.role,
            learner_id=user.learner_id,
            instructor_id=user.instructor_id,
            linked_learner_ids=user.linked_learner_list,
        ),
    )


@router.get("/me", response_model=CurrentUser)
def get_me(user: CurrentUser = Depends(get_current_user)):
    return user


@router.get("/demo-accounts", response_model=list[DemoAccountInfo])
def list_demo_accounts(db: Session = Depends(get_db)):
    users = db.query(User).order_by(User.role, User.email).all()
    return [
        DemoAccountInfo(
            email=u.email,
            name=u.name,
            role=u.role,
            learner_id=u.learner_id,
            instructor_id=u.instructor_id,
        )
        for u in users
    ]
