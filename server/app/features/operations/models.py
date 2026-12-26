from datetime import datetime
from sqlalchemy import (
    Boolean,
    Column,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    JSON,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import relationship

from app.core.database import Base


class Instructor(Base):
    __tablename__ = "ops_instructors"

    id = Column(String(32), primary_key=True)
    name = Column(String(120), nullable=False)
    phone = Column(String(32), nullable=False)
    email = Column(String(120), nullable=True)
    gender = Column(String(16), nullable=False, default="other")  # male, female, other
    qualifications = Column(String(255), nullable=False, default="LMV-TR")
    experience_years = Column(Integer, nullable=False, default=1)
    vehicle_types = Column(JSON, nullable=False, default=list)  # ["car"], ["scooter"], ["car", "scooter"]
    hourly_rate_paise = Column(Integer, nullable=False, default=20000)  # ₹200/hr
    status = Column(String(24), nullable=False, default="active")  # active, on_leave, inactive
    bio = Column(Text, nullable=True)
    created_at = Column(DateTime, nullable=False, default=datetime.utcnow)

    shifts = relationship("InstructorShift", back_populates="instructor", cascade="all, delete-orphan")
    leaves = relationship("InstructorLeave", back_populates="instructor", cascade="all, delete-orphan")


class InstructorShift(Base):
    __tablename__ = "ops_instructor_shifts"

    id = Column(String(64), primary_key=True)
    instructor_id = Column(String(32), ForeignKey("ops_instructors.id", ondelete="CASCADE"), nullable=False, index=True)
    day_of_week = Column(Integer, nullable=False)  # 0=Monday .. 6=Sunday
    shift_type = Column(String(16), nullable=False)  # morning, evening
    start_time = Column(String(5), nullable=False)  # HH:MM in Asia/Kolkata
    end_time = Column(String(5), nullable=False)  # HH:MM in Asia/Kolkata
    is_active = Column(Boolean, nullable=False, default=True)

    instructor = relationship("Instructor", back_populates="shifts")

    __table_args__ = (
        Index("ix_ops_shift_instructor_day", "instructor_id", "day_of_week"),
    )


class InstructorLeave(Base):
    __tablename__ = "ops_instructor_leaves"

    id = Column(String(64), primary_key=True)
    instructor_id = Column(String(32), ForeignKey("ops_instructors.id", ondelete="CASCADE"), nullable=False, index=True)
    leave_type = Column(String(16), nullable=False)  # sick, planned
    start_dt = Column(DateTime, nullable=False)  # UTC naive
    end_dt = Column(DateTime, nullable=False)  # UTC naive
    reason = Column(Text, nullable=True)
    status = Column(String(24), nullable=False, default="approved")  # approved, cancelled
    created_at = Column(DateTime, nullable=False, default=datetime.utcnow)

    instructor = relationship("Instructor", back_populates="leaves")

    __table_args__ = (
        Index("ix_ops_leave_instructor_window", "instructor_id", "start_dt", "end_dt"),
    )


class Lesson(Base):
    """Single authoritative booking & lesson record for FirstGear operations."""
    __tablename__ = "ops_lessons"

    id = Column(String(64), primary_key=True)
    learner_id = Column(String(32), nullable=False, index=True)
    enrollment_id = Column(String(32), nullable=True, index=True)
    instructor_id = Column(String(32), ForeignKey("ops_instructors.id"), nullable=True, index=True)
    vehicle_id = Column(String(32), nullable=True, index=True)  # Owned by Shantanu's fleet module
    vehicle_type = Column(String(16), nullable=False)  # car, scooter
    kind = Column(String(24), nullable=False)  # trial, road, theory, simulator, extra, refresher, rto
    status = Column(String(24), nullable=False, default="booked", index=True)  # booked, completed, cancelled, late_cancelled, needs_rebooking

    scheduled_start = Column(DateTime, nullable=False, index=True)  # UTC naive
    scheduled_end = Column(DateTime, nullable=False, index=True)  # UTC naive
    actual_start = Column(DateTime, nullable=True)
    actual_end = Column(DateTime, nullable=True)
    actual_minutes = Column(Integer, nullable=True)

    attendance = Column(String(16), nullable=False, default="pending")  # pending, present, absent
    driver_id = Column(String(32), nullable=True)  # Actual driver recorded on completion
    pickup_required = Column(Boolean, nullable=False, default=False)
    pickup_address = Column(String(255), nullable=True)

    charge_paise = Column(Integer, nullable=False, default=0)  # Extra/refresher charge in paise
    credit_consumed = Column(Boolean, nullable=False, default=False)
    billed_synced = Column(Boolean, nullable=False, default=False)
    billing_sync_ref = Column(String(64), nullable=True)

    cancel_reason = Column(String(255), nullable=True)
    cancelled_by = Column(String(64), nullable=True)
    cancelled_at = Column(DateTime, nullable=True)
    completed_by = Column(String(64), nullable=True)
    completed_at = Column(DateTime, nullable=True)

    disrupted_by_event_id = Column(String(64), nullable=True)
    notes = Column(Text, nullable=True)
    idempotency_key = Column(String(128), nullable=True, unique=True)
    reminder_dedupe_key = Column(String(128), nullable=True)

    created_at = Column(DateTime, nullable=False, default=datetime.utcnow)
    updated_at = Column(DateTime, nullable=False, default=datetime.utcnow, onupdate=datetime.utcnow)

    history = relationship("LessonAssignmentHistory", back_populates="lesson", cascade="all, delete-orphan")
    feedback = relationship("LessonFeedback", back_populates="lesson", uselist=False, cascade="all, delete-orphan")

    __table_args__ = (
        Index("ix_ops_lesson_instructor_window", "instructor_id", "scheduled_start", "scheduled_end"),
        Index("ix_ops_lesson_vehicle_window", "vehicle_id", "scheduled_start", "scheduled_end"),
        Index("ix_ops_lesson_learner_window", "learner_id", "scheduled_start", "scheduled_end"),
    )


class LessonAssignmentHistory(Base):
    __tablename__ = "ops_lesson_assignment_history"

    id = Column(String(64), primary_key=True)
    lesson_id = Column(String(64), ForeignKey("ops_lessons.id", ondelete="CASCADE"), nullable=False, index=True)
    event_type = Column(String(32), nullable=False)  # created, rescheduled, reassigned_instructor, reassigned_vehicle, disruption_queued, cancelled, completed
    previous_instructor_id = Column(String(32), nullable=True)
    new_instructor_id = Column(String(32), nullable=True)
    previous_vehicle_id = Column(String(32), nullable=True)
    new_vehicle_id = Column(String(32), nullable=True)
    previous_start = Column(DateTime, nullable=True)
    previous_end = Column(DateTime, nullable=True)
    new_start = Column(DateTime, nullable=True)
    new_end = Column(DateTime, nullable=True)
    reason = Column(Text, nullable=True)
    actor_user_id = Column(String(64), nullable=True)
    created_at = Column(DateTime, nullable=False, default=datetime.utcnow)

    lesson = relationship("Lesson", back_populates="history")


class LessonFeedback(Base):
    __tablename__ = "ops_lesson_feedback"

    id = Column(String(64), primary_key=True)
    lesson_id = Column(String(64), ForeignKey("ops_lessons.id", ondelete="CASCADE"), nullable=False, unique=True, index=True)
    learner_id = Column(String(32), nullable=False, index=True)
    instructor_id = Column(String(32), ForeignKey("ops_instructors.id"), nullable=False)
    topics_covered = Column(JSON, nullable=False, default=list)
    strengths = Column(Text, nullable=True)
    weaknesses = Column(Text, nullable=True)
    mistakes = Column(Text, nullable=True)
    feedback_text = Column(Text, nullable=True)
    recommended_next_practice = Column(Text, nullable=True)
    created_at = Column(DateTime, nullable=False, default=datetime.utcnow)
    updated_at = Column(DateTime, nullable=False, default=datetime.utcnow, onupdate=datetime.utcnow)

    lesson = relationship("Lesson", back_populates="feedback")
    ratings = relationship("SkillRating", back_populates="feedback", cascade="all, delete-orphan")


class SkillRating(Base):
    __tablename__ = "ops_skill_ratings"

    id = Column(String(64), primary_key=True)
    feedback_id = Column(String(64), ForeignKey("ops_lesson_feedback.id", ondelete="CASCADE"), nullable=False, index=True)
    lesson_id = Column(String(64), ForeignKey("ops_lessons.id", ondelete="CASCADE"), nullable=False, index=True)
    learner_id = Column(String(32), nullable=False, index=True)
    skill_code = Column(String(40), nullable=False)
    skill_label = Column(String(80), nullable=False)
    vehicle_type = Column(String(16), nullable=False)
    rating = Column(Integer, nullable=False)  # 1..5
    practised = Column(Boolean, nullable=False, default=True)
    notes = Column(String(255), nullable=True)

    feedback = relationship("LessonFeedback", back_populates="ratings")

    __table_args__ = (
        UniqueConstraint("feedback_id", "skill_code", name="uq_ops_skill_feedback_code"),
    )


class DisruptionEvent(Base):
    __tablename__ = "ops_disruption_events"

    id = Column(String(64), primary_key=True)
    idempotency_key = Column(String(128), nullable=False, unique=True, index=True)
    disruption_type = Column(String(32), nullable=False)  # vehicle_breakdown, instructor_sick
    target_id = Column(String(32), nullable=False, index=True)
    start_dt = Column(DateTime, nullable=False)
    end_dt = Column(DateTime, nullable=False)
    reason = Column(Text, nullable=True)
    summary_json = Column(JSON, nullable=False, default=dict)
    processed_at = Column(DateTime, nullable=False, default=datetime.utcnow)


class IdempotencyRecord(Base):
    __tablename__ = "ops_idempotency_records"

    id = Column(String(64), primary_key=True)
    key = Column(String(128), nullable=False, unique=True, index=True)
    endpoint = Column(String(128), nullable=False)
    response_status = Column(Integer, nullable=False, default=200)
    response_body = Column(JSON, nullable=False, default=dict)
    created_at = Column(DateTime, nullable=False, default=datetime.utcnow)
