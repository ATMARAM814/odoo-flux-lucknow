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
    verify_password,
)

router = APIRouter(prefix="/auth", tags=["auth"])


class LoginRequest(CamelModel):
    email: str
    password: str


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
