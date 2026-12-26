from sqlalchemy.orm import Session

from app.core.models import User
from app.core.security import hash_password

DEMO_PASSWORD = "password123"

DEMO_USERS = [
    {
        "id": "U-ADMIN",
        "email": "admin@firstgear.in",
        "name": "Vikram Deshmukh",
        "role": "admin",
        "phone": "+91-9822000001",
        "learner_id": None,
        "instructor_id": None,
        "linked_learner_ids": None,
    },
    {
        "id": "U-STAFF",
        "email": "staff@firstgear.in",
        "name": "Sneha Kulkarni",
        "role": "staff",
        "phone": "+91-9822000002",
        "learner_id": None,
        "instructor_id": None,
        "linked_learner_ids": None,
    },
    {
        "id": "U-I02",
        "email": "instructor@firstgear.in",
        "name": "Ramesh Joshi",
        "role": "instructor",
        "phone": "+91-9822000003",
        "learner_id": None,
        "instructor_id": "I02",
        "linked_learner_ids": None,
    },
    {
        "id": "U-L01",
        "email": "rahul@firstgear.in",
        "name": "Rahul Sharma",
        "role": "learner",
        "phone": "+91-9822000011",
        "learner_id": "L01",
        "instructor_id": None,
        "linked_learner_ids": None,
    },
    {
        "id": "U-L02",
        "email": "priya@firstgear.in",
        "name": "Priya Nair",
        "role": "learner",
        "phone": "+91-9822000012",
        "learner_id": "L02",
        "instructor_id": None,
        "linked_learner_ids": None,
    },
    {
        "id": "U-P01",
        "email": "parent@firstgear.in",
        "name": "Suresh Sharma",
        "role": "parent",
        "phone": "+91-9822000021",
        "learner_id": None,
        "instructor_id": None,
        "linked_learner_ids": "L01",
    },
    {
        "id": "U-MECH",
        "email": "mechanic@firstgear.in",
        "name": "Manoj Patil",
        "role": "mechanic",
        "phone": "+91-9822000031",
        "learner_id": None,
        "instructor_id": None,
        "linked_learner_ids": None,
    },
]


def seed_demo_users(db: Session) -> None:
    for item in DEMO_USERS:
        existing = db.query(User).filter(User.id == item["id"]).first()
        if not existing:
            db.add(
                User(
                    id=item["id"],
                    email=item["email"],
                    name=item["name"],
                    role=item["role"],
                    password_hash=hash_password(DEMO_PASSWORD),
                    phone=item["phone"],
                    learner_id=item["learner_id"],
                    instructor_id=item["instructor_id"],
                    linked_learner_ids=item["linked_learner_ids"],
                )
            )
    db.commit()
