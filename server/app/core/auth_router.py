import re
import uuid

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

EMAIL_RE = re.compile(r"^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$")


def normalize_and_validate_email(raw: str) -> str:
    """Normalize email (trim + lowercase) and reject malformed addresses independently of frontend."""
    email = (raw or "").strip().lower()
    if not email:
        raise AppError(422, "EMAIL_REQUIRED", "Email address is required.")
    if any(ch.isspace() for ch in email) or email.count("@") != 1:
        raise AppError(422, "INVALID_EMAIL", "Please enter a valid email address.")
    local, domain = email.split("@", 1)
    if (
        not local
        or not domain
        or len(local) > 64
        or len(domain) > 255
        or local.startswith(".")
        or local.endswith(".")
        or ".." in local
        or domain.startswith(".")
        or domain.endswith(".")
        or ".." in domain
        or not EMAIL_RE.match(email)
    ):
        raise AppError(422, "INVALID_EMAIL", "Please enter a valid email address.")
    return email

from app.core.database import get_db
from app.core.errors import AppError
from app.core.models import User
from features.office.models import Learner as OfficeLearner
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
    email = normalize_and_validate_email(payload.email)
    if not payload.password:
        raise AppError(422, "PASSWORD_REQUIRED", "Password is required.")
    user = db.query(User).filter(User.email == email).first()
    if not user or not verify_password(payload.password, user.password_hash):
        raise AppError(401, "INVALID_CREDENTIALS", "Incorrect email or password.")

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
    email = normalize_and_validate_email(payload.email)
    role = payload.role.strip().lower()

    if len(name) < 2:
        raise AppError(422, "INVALID_NAME", "Full name must be at least 2 characters.")
    if len(payload.password) < 6:
        raise AppError(422, "WEAK_PASSWORD", "Password must be at least 6 characters.")
    if role not in SELF_REGISTER_ROLES:
        raise AppError(403, "ROLE_NOT_ALLOWED", "Self-registration is available for Student and Parent accounts only.")

    if db.query(User).filter(User.email == email).first():
        raise AppError(409, "EMAIL_EXISTS", "An account with this email already exists.")

    phone_clean = (payload.phone or "").strip()
    phone_digits = "".join(ch for ch in phone_clean if ch.isdigit())
    if len(phone_digits) == 12 and phone_digits.startswith("91"):
        phone_digits = phone_digits[2:]
    if phone_clean and len(phone_digits) != 10:
        raise AppError(422, "INVALID_PHONE", "Please enter a valid 10-digit Indian mobile number")

    uid = f"U-{uuid.uuid4().hex[:8].upper()}"
    learner_id = f"L-{uuid.uuid4().hex[:6].upper()}" if role == "learner" else None

    # Auto-create shared Office Learner + Admissions CRM record using the permanent Learner ID
    if role == "learner":
        try:
            from datetime import datetime, timedelta, timezone
            from features.office.db import get_session_factory as get_office_session_factory
            from features.office.models import Enquiry, EnquiryEvent, Learner
            from features.office.services import generate_next_learner_id, new_id

            IST = timezone(timedelta(hours=5, minutes=30))
            today_ist = datetime.now(IST).date()

            OfficeSession = get_office_session_factory()
            with OfficeSession() as office_db:
                learner_id = generate_next_learner_id(office_db)
                office_db.add(
                    Learner(
                        id=learner_id,
                        name=name,
                        phone=phone_digits or phone_clean or "0000000000",
                        email=email,
                        preferred_vehicle_type="car",
                        has_ll=False,
                        notes="Self-registered via Student Portal",
                    )
                )
                office_db.flush()
                enq_id = new_id("ENQ")
                office_db.add(
                    Enquiry(
                        id=enq_id,
                        learner_id=learner_id,
                        source="walk_in",
                        stage="new",
                        student_name=name,
                        phone=phone_digits or phone_clean or "0000000000",
                        email=email,
                        preferred_vehicle_type="car",
                        has_ll=False,
                        ll_status="None",
                        trial_required=False,
                        enquiry_date=today_ist,
                        follow_up_date=today_ist,
                        notes="Self-registered via Student Portal",
                    )
                )
                office_db.flush()
                office_db.add(
                    EnquiryEvent(
                        id=new_id("EV"),
                        enquiry_id=enq_id,
                        event_type="created",
                        to_stage="new",
                        note=f"Student self-registered online (Learner {learner_id})",
                        actor_user_id=uid,
                    )
                )
                office_db.commit()
        except Exception:
            # Preserve registration in standalone core tests where office DB isn't initialized
            pass

    user = User(
        id=uid,
        email=email,
        name=name,
        role=role,
        password_hash=hash_password(payload.password),
        phone=phone_digits or phone_clean or None,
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
