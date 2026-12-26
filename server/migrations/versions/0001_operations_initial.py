"""Create FirstGear operations domain tables

Revision ID: 0001_operations_initial
Revises:
Create Date: 2026-12-26
"""
from alembic import op
import sqlalchemy as sa

revision = "0001_operations_initial"
down_revision = None
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "ops_instructors",
        sa.Column("id", sa.String(32), primary_key=True),
        sa.Column("name", sa.String(120), nullable=False),
        sa.Column("phone", sa.String(32), nullable=False),
        sa.Column("email", sa.String(120), nullable=True),
        sa.Column("gender", sa.String(16), nullable=False, server_default="other"),
        sa.Column("qualifications", sa.String(255), nullable=False, server_default="LMV-TR"),
        sa.Column("experience_years", sa.Integer(), nullable=False, server_default="1"),
        sa.Column("vehicle_types", sa.JSON(), nullable=False),
        sa.Column("hourly_rate_paise", sa.Integer(), nullable=False, server_default="20000"),
        sa.Column("status", sa.String(24), nullable=False, server_default="active"),
        sa.Column("bio", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(), nullable=False),
    )

    op.create_table(
        "ops_instructor_shifts",
        sa.Column("id", sa.String(64), primary_key=True),
        sa.Column("instructor_id", sa.String(32), sa.ForeignKey("ops_instructors.id", ondelete="CASCADE"), nullable=False),
        sa.Column("day_of_week", sa.Integer(), nullable=False),
        sa.Column("shift_type", sa.String(16), nullable=False),
        sa.Column("start_time", sa.String(5), nullable=False),
        sa.Column("end_time", sa.String(5), nullable=False),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()),
    )
    op.create_index("ix_ops_shift_instructor_day", "ops_instructor_shifts", ["instructor_id", "day_of_week"])

    op.create_table(
        "ops_instructor_leaves",
        sa.Column("id", sa.String(64), primary_key=True),
        sa.Column("instructor_id", sa.String(32), sa.ForeignKey("ops_instructors.id", ondelete="CASCADE"), nullable=False),
        sa.Column("leave_type", sa.String(16), nullable=False),
        sa.Column("start_dt", sa.DateTime(), nullable=False),
        sa.Column("end_dt", sa.DateTime(), nullable=False),
        sa.Column("reason", sa.Text(), nullable=True),
        sa.Column("status", sa.String(24), nullable=False, server_default="approved"),
        sa.Column("created_at", sa.DateTime(), nullable=False),
    )
    op.create_index("ix_ops_leave_instructor_window", "ops_instructor_leaves", ["instructor_id", "start_dt", "end_dt"])

    op.create_table(
        "ops_lessons",
        sa.Column("id", sa.String(64), primary_key=True),
        sa.Column("learner_id", sa.String(32), nullable=False),
        sa.Column("enrollment_id", sa.String(32), nullable=True),
        sa.Column("instructor_id", sa.String(32), sa.ForeignKey("ops_instructors.id"), nullable=True),
        sa.Column("vehicle_id", sa.String(32), nullable=True),
        sa.Column("vehicle_type", sa.String(16), nullable=False),
        sa.Column("kind", sa.String(24), nullable=False),
        sa.Column("status", sa.String(24), nullable=False, server_default="booked"),
        sa.Column("scheduled_start", sa.DateTime(), nullable=False),
        sa.Column("scheduled_end", sa.DateTime(), nullable=False),
        sa.Column("actual_start", sa.DateTime(), nullable=True),
        sa.Column("actual_end", sa.DateTime(), nullable=True),
        sa.Column("actual_minutes", sa.Integer(), nullable=True),
        sa.Column("attendance", sa.String(16), nullable=False, server_default="pending"),
        sa.Column("driver_id", sa.String(32), nullable=True),
        sa.Column("pickup_required", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("pickup_address", sa.String(255), nullable=True),
        sa.Column("charge_paise", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("credit_consumed", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("billed_synced", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("billing_sync_ref", sa.String(64), nullable=True),
        sa.Column("cancel_reason", sa.String(255), nullable=True),
        sa.Column("cancelled_by", sa.String(64), nullable=True),
        sa.Column("cancelled_at", sa.DateTime(), nullable=True),
        sa.Column("completed_by", sa.String(64), nullable=True),
        sa.Column("completed_at", sa.DateTime(), nullable=True),
        sa.Column("disrupted_by_event_id", sa.String(64), nullable=True),
        sa.Column("notes", sa.Text(), nullable=True),
        sa.Column("idempotency_key", sa.String(128), nullable=True, unique=True),
        sa.Column("reminder_dedupe_key", sa.String(128), nullable=True),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.Column("updated_at", sa.DateTime(), nullable=False),
    )
    op.create_index("ix_ops_lesson_instructor_window", "ops_lessons", ["instructor_id", "scheduled_start", "scheduled_end"])
    op.create_index("ix_ops_lesson_vehicle_window", "ops_lessons", ["vehicle_id", "scheduled_start", "scheduled_end"])
    op.create_index("ix_ops_lesson_learner_window", "ops_lessons", ["learner_id", "scheduled_start", "scheduled_end"])

    op.create_table(
        "ops_lesson_assignment_history",
        sa.Column("id", sa.String(64), primary_key=True),
        sa.Column("lesson_id", sa.String(64), sa.ForeignKey("ops_lessons.id", ondelete="CASCADE"), nullable=False),
        sa.Column("event_type", sa.String(32), nullable=False),
        sa.Column("previous_instructor_id", sa.String(32), nullable=True),
        sa.Column("new_instructor_id", sa.String(32), nullable=True),
        sa.Column("previous_vehicle_id", sa.String(32), nullable=True),
        sa.Column("new_vehicle_id", sa.String(32), nullable=True),
        sa.Column("previous_start", sa.DateTime(), nullable=True),
        sa.Column("previous_end", sa.DateTime(), nullable=True),
        sa.Column("new_start", sa.DateTime(), nullable=True),
        sa.Column("new_end", sa.DateTime(), nullable=True),
        sa.Column("reason", sa.Text(), nullable=True),
        sa.Column("actor_user_id", sa.String(64), nullable=True),
        sa.Column("created_at", sa.DateTime(), nullable=False),
    )
    op.create_index("ix_ops_hist_lesson", "ops_lesson_assignment_history", ["lesson_id"])

    op.create_table(
        "ops_lesson_feedback",
        sa.Column("id", sa.String(64), primary_key=True),
        sa.Column("lesson_id", sa.String(64), sa.ForeignKey("ops_lessons.id", ondelete="CASCADE"), nullable=False, unique=True),
        sa.Column("learner_id", sa.String(32), nullable=False),
        sa.Column("instructor_id", sa.String(32), sa.ForeignKey("ops_instructors.id"), nullable=False),
        sa.Column("topics_covered", sa.JSON(), nullable=False),
        sa.Column("strengths", sa.Text(), nullable=True),
        sa.Column("weaknesses", sa.Text(), nullable=True),
        sa.Column("mistakes", sa.Text(), nullable=True),
        sa.Column("feedback_text", sa.Text(), nullable=True),
        sa.Column("recommended_next_practice", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.Column("updated_at", sa.DateTime(), nullable=False),
    )
    op.create_index("ix_ops_feedback_learner", "ops_lesson_feedback", ["learner_id"])

    op.create_table(
        "ops_skill_ratings",
        sa.Column("id", sa.String(64), primary_key=True),
        sa.Column("feedback_id", sa.String(64), sa.ForeignKey("ops_lesson_feedback.id", ondelete="CASCADE"), nullable=False),
        sa.Column("lesson_id", sa.String(64), sa.ForeignKey("ops_lessons.id", ondelete="CASCADE"), nullable=False),
        sa.Column("learner_id", sa.String(32), nullable=False),
        sa.Column("skill_code", sa.String(40), nullable=False),
        sa.Column("skill_label", sa.String(80), nullable=False),
        sa.Column("vehicle_type", sa.String(16), nullable=False),
        sa.Column("rating", sa.Integer(), nullable=False),
        sa.Column("practised", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("notes", sa.String(255), nullable=True),
        sa.UniqueConstraint("feedback_id", "skill_code", name="uq_ops_skill_feedback_code"),
    )

    op.create_table(
        "ops_disruption_events",
        sa.Column("id", sa.String(64), primary_key=True),
        sa.Column("idempotency_key", sa.String(128), nullable=False, unique=True),
        sa.Column("disruption_type", sa.String(32), nullable=False),
        sa.Column("target_id", sa.String(32), nullable=False),
        sa.Column("start_dt", sa.DateTime(), nullable=False),
        sa.Column("end_dt", sa.DateTime(), nullable=False),
        sa.Column("reason", sa.Text(), nullable=True),
        sa.Column("summary_json", sa.JSON(), nullable=False),
        sa.Column("processed_at", sa.DateTime(), nullable=False),
    )

    op.create_table(
        "ops_idempotency_records",
        sa.Column("id", sa.String(64), primary_key=True),
        sa.Column("key", sa.String(128), nullable=False, unique=True),
        sa.Column("endpoint", sa.String(128), nullable=False),
        sa.Column("response_status", sa.Integer(), nullable=False, server_default="200"),
        sa.Column("response_body", sa.JSON(), nullable=False),
        sa.Column("created_at", sa.DateTime(), nullable=False),
    )


def downgrade() -> None:
    op.drop_table("ops_idempotency_records")
    op.drop_table("ops_disruption_events")
    op.drop_table("ops_skill_ratings")
    op.drop_table("ops_lesson_feedback")
    op.drop_table("ops_lesson_assignment_history")
    op.drop_table("ops_lessons")
    op.drop_table("ops_instructor_leaves")
    op.drop_table("ops_instructor_shifts")
    op.drop_table("ops_instructors")
