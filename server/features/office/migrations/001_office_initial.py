"""Alembic migration for Office domain tables (office_*).

Revision ID: office_001_initial
Revises: None
"""
from __future__ import annotations

from alembic import op
import sqlalchemy as sa

revision = "office_001_initial"
down_revision = None
branch_labels = ("office",)
depends_on = None


def upgrade() -> None:
    op.create_table(
        "office_settings",
        sa.Column("id", sa.String(32), primary_key=True),
        sa.Column("gst_rate_bps", sa.Integer(), nullable=False, server_default="1800"),
        sa.Column("gst_inclusive", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("extra_lesson_price_paise", sa.Integer(), nullable=False, server_default="45000"),
        sa.Column("school_name", sa.String(120), nullable=False),
        sa.Column("school_address", sa.String(255), nullable=False),
        sa.Column("school_gstin", sa.String(32), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
    )

    op.create_table(
        "office_learners",
        sa.Column("id", sa.String(32), primary_key=True),
        sa.Column("name", sa.String(160), nullable=False),
        sa.Column("age", sa.Integer(), nullable=True),
        sa.Column("phone", sa.String(32), nullable=False),
        sa.Column("email", sa.String(160), nullable=True),
        sa.Column("address", sa.Text(), nullable=True),
        sa.Column("pickup_location", sa.String(255), nullable=True),
        sa.Column("preferred_time", sa.String(80), nullable=True),
        sa.Column("preferred_vehicle_type", sa.String(32), nullable=True),
        sa.Column("instructor_preference", sa.String(64), nullable=True),
        sa.Column("has_ll", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("ll_number", sa.String(64), nullable=True),
        sa.Column("has_dl", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("dl_number", sa.String(64), nullable=True),
        sa.Column("document_status", sa.String(32), nullable=False, server_default="missing"),
        sa.Column("guardian_name", sa.String(160), nullable=True),
        sa.Column("guardian_phone", sa.String(32), nullable=True),
        sa.Column("notes", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_office_learners_name", "office_learners", ["name"])
    op.create_index("ix_office_learners_phone", "office_learners", ["phone"])

    op.create_table(
        "office_parent_links",
        sa.Column("id", sa.String(32), primary_key=True),
        sa.Column("parent_user_id", sa.String(64), nullable=False),
        sa.Column("learner_id", sa.String(32), sa.ForeignKey("office_learners.id", ondelete="CASCADE"), nullable=False),
        sa.Column("parent_name", sa.String(160), nullable=False, server_default=""),
        sa.Column("parent_phone", sa.String(32), nullable=True),
        sa.Column("relationship_label", sa.String(64), nullable=False, server_default="Guardian"),
        sa.Column("verified", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("parent_user_id", "learner_id", name="uq_office_parent_learner"),
    )

    op.create_table(
        "office_enquiries",
        sa.Column("id", sa.String(32), primary_key=True),
        sa.Column("learner_id", sa.String(32), sa.ForeignKey("office_learners.id", ondelete="SET NULL"), nullable=True),
        sa.Column("source", sa.String(32), nullable=False),
        sa.Column("stage", sa.String(32), nullable=False, server_default="new"),
        sa.Column("student_name", sa.String(160), nullable=False),
        sa.Column("age", sa.Integer(), nullable=True),
        sa.Column("phone", sa.String(32), nullable=False),
        sa.Column("email", sa.String(160), nullable=True),
        sa.Column("address", sa.Text(), nullable=True),
        sa.Column("preferred_vehicle_type", sa.String(32), nullable=False, server_default="car"),
        sa.Column("has_ll", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("ll_status", sa.String(64), nullable=True),
        sa.Column("preferred_lesson_time", sa.String(80), nullable=True),
        sa.Column("pickup_location", sa.String(255), nullable=True),
        sa.Column("instructor_preference", sa.String(64), nullable=True),
        sa.Column("trial_required", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("trial_booking_id", sa.String(64), nullable=True),
        sa.Column("trial_notes", sa.Text(), nullable=True),
        sa.Column("follow_up_date", sa.Date(), nullable=True),
        sa.Column("enquiry_date", sa.Date(), nullable=False),
        sa.Column("notes", sa.Text(), nullable=True),
        sa.Column("converted_enrollment_id", sa.String(32), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
    )

    op.create_table(
        "office_enquiry_events",
        sa.Column("id", sa.String(32), primary_key=True),
        sa.Column("enquiry_id", sa.String(32), sa.ForeignKey("office_enquiries.id", ondelete="CASCADE"), nullable=False),
        sa.Column("event_type", sa.String(64), nullable=False),
        sa.Column("from_stage", sa.String(32), nullable=True),
        sa.Column("to_stage", sa.String(32), nullable=True),
        sa.Column("note", sa.Text(), nullable=True),
        sa.Column("actor_user_id", sa.String(64), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )

    op.create_table(
        "office_courses",
        sa.Column("id", sa.String(32), primary_key=True),
        sa.Column("code", sa.String(32), nullable=False, unique=True),
        sa.Column("name", sa.String(120), nullable=False),
        sa.Column("description", sa.Text(), nullable=False, server_default=""),
        sa.Column("vehicle_type", sa.String(32), nullable=False),
        sa.Column("price_paise", sa.Integer(), nullable=False),
        sa.Column("included_lessons", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("duration_min", sa.Integer(), nullable=False),
        sa.Column("simulator_count", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("includes_home_pickup", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("includes_theory", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("includes_licence_assistance", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("includes_rto_booking", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("includes_test_car", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("requires_existing_licence", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("is_pay_per_lesson", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("extra_price_paise", sa.Integer(), nullable=False, server_default="45000"),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint("price_paise >= 0", name="ck_office_course_price_nonneg"),
        sa.CheckConstraint("extra_price_paise >= 0", name="ck_office_course_extra_nonneg"),
        sa.CheckConstraint("duration_min > 0", name="ck_office_course_duration_pos"),
    )

    op.create_table(
        "office_enrollments",
        sa.Column("id", sa.String(32), primary_key=True),
        sa.Column("learner_id", sa.String(32), sa.ForeignKey("office_learners.id", ondelete="CASCADE"), nullable=False),
        sa.Column("course_id", sa.String(32), sa.ForeignKey("office_courses.id", ondelete="RESTRICT"), nullable=False),
        sa.Column("source_enquiry_id", sa.String(32), sa.ForeignKey("office_enquiries.id", ondelete="SET NULL"), nullable=True),
        sa.Column("course_code", sa.String(32), nullable=False),
        sa.Column("course_name_snapshot", sa.String(120), nullable=False),
        sa.Column("vehicle_type", sa.String(32), nullable=False),
        sa.Column("price_paise_snapshot", sa.Integer(), nullable=False),
        sa.Column("included_lessons", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("duration_min", sa.Integer(), nullable=False),
        sa.Column("simulator_count", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("extra_price_paise", sa.Integer(), nullable=False, server_default="45000"),
        sa.Column("includes_home_pickup_snapshot", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("includes_theory_snapshot", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("includes_licence_assistance_snapshot", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("includes_rto_booking_snapshot", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("includes_test_car_snapshot", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("payment_plan", sa.String(32), nullable=False, server_default="half_split"),
        sa.Column("status", sa.String(32), nullable=False, server_default="active"),
        sa.Column("enrolled_on", sa.Date(), nullable=False),
        sa.Column("notes", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint("price_paise_snapshot >= 0", name="ck_office_enrollment_price_nonneg"),
    )

    op.create_table(
        "office_documents",
        sa.Column("id", sa.String(32), primary_key=True),
        sa.Column("learner_id", sa.String(32), sa.ForeignKey("office_learners.id", ondelete="CASCADE"), nullable=False),
        sa.Column("doc_type", sa.String(40), nullable=False),
        sa.Column("title", sa.String(160), nullable=False, server_default=""),
        sa.Column("status", sa.String(32), nullable=False, server_default="received"),
        sa.Column("file_name", sa.String(255), nullable=True),
        sa.Column("mime_type", sa.String(120), nullable=True),
        sa.Column("size_bytes", sa.Integer(), nullable=True),
        sa.Column("storage_path", sa.String(500), nullable=True),
        sa.Column("signature_data_url", sa.Text(), nullable=True),
        sa.Column("signed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("verified_by", sa.String(64), nullable=True),
        sa.Column("verified_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("notes", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
    )

    op.create_table(
        "office_invoices",
        sa.Column("id", sa.String(32), primary_key=True),
        sa.Column("invoice_number", sa.String(64), nullable=False, unique=True),
        sa.Column("learner_id", sa.String(32), sa.ForeignKey("office_learners.id", ondelete="RESTRICT"), nullable=False),
        sa.Column("enrollment_id", sa.String(32), sa.ForeignKey("office_enrollments.id", ondelete="SET NULL"), nullable=True),
        sa.Column("issue_date", sa.Date(), nullable=False),
        sa.Column("due_date", sa.Date(), nullable=True),
        sa.Column("subtotal_paise", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("discount_paise", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("gst_rate_bps", sa.Integer(), nullable=False, server_default="1800"),
        sa.Column("gst_inclusive", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("gst_paise", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("govt_fee_paise", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("total_paise", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("paid_paise", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("due_paise", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("status", sa.String(32), nullable=False, server_default="unpaid"),
        sa.Column("notes", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint("total_paise >= 0", name="ck_office_inv_total_nonneg"),
        sa.CheckConstraint("paid_paise >= 0", name="ck_office_inv_paid_nonneg"),
        sa.CheckConstraint("due_paise >= 0", name="ck_office_inv_due_nonneg"),
    )

    op.create_table(
        "office_invoice_items",
        sa.Column("id", sa.String(32), primary_key=True),
        sa.Column("invoice_id", sa.String(32), sa.ForeignKey("office_invoices.id", ondelete="CASCADE"), nullable=False),
        sa.Column("category", sa.String(32), nullable=False),
        sa.Column("description", sa.String(255), nullable=False),
        sa.Column("quantity", sa.Integer(), nullable=False, server_default="1"),
        sa.Column("unit_price_paise", sa.Integer(), nullable=False),
        sa.Column("amount_paise", sa.Integer(), nullable=False),
        sa.Column("is_govt_fee", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("is_taxable", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("source_lesson_id", sa.String(64), nullable=True),
        sa.Column("course_code_ref", sa.String(32), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint("quantity > 0", name="ck_office_item_qty_pos"),
        sa.CheckConstraint("unit_price_paise >= 0", name="ck_office_item_unit_nonneg"),
        sa.CheckConstraint("amount_paise >= 0", name="ck_office_item_amt_nonneg"),
        sa.UniqueConstraint("source_lesson_id", name="uq_office_item_source_lesson"),
    )

    op.create_table(
        "office_payments",
        sa.Column("id", sa.String(32), primary_key=True),
        sa.Column("invoice_id", sa.String(32), sa.ForeignKey("office_invoices.id", ondelete="RESTRICT"), nullable=False),
        sa.Column("learner_id", sa.String(32), sa.ForeignKey("office_learners.id", ondelete="RESTRICT"), nullable=False),
        sa.Column("receipt_number", sa.String(64), nullable=False, unique=True),
        sa.Column("amount_paise", sa.Integer(), nullable=False),
        sa.Column("method", sa.String(24), nullable=False),
        sa.Column("reference", sa.String(120), nullable=True),
        sa.Column("received_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("recorded_by", sa.String(64), nullable=False),
        sa.Column("idempotency_key", sa.String(128), nullable=True),
        sa.Column("notes", sa.Text(), nullable=True),
        sa.CheckConstraint("amount_paise > 0", name="ck_office_payment_amt_pos"),
        sa.UniqueConstraint("idempotency_key", name="uq_office_payment_idem"),
    )

    op.create_table(
        "office_idempotency_keys",
        sa.Column("id", sa.String(32), primary_key=True),
        sa.Column("key", sa.String(128), nullable=False),
        sa.Column("method", sa.String(16), nullable=False),
        sa.Column("path", sa.String(255), nullable=False),
        sa.Column("status_code", sa.Integer(), nullable=False),
        sa.Column("response_json", sa.Text(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_office_idem_lookup", "office_idempotency_keys", ["key", "method", "path"], unique=True)


def downgrade() -> None:
    op.drop_index("ix_office_idem_lookup", table_name="office_idempotency_keys")
    op.drop_table("office_idempotency_keys")
    op.drop_table("office_payments")
    op.drop_table("office_invoice_items")
    op.drop_table("office_invoices")
    op.drop_table("office_documents")
    op.drop_table("office_enrollments")
    op.drop_table("office_courses")
    op.drop_table("office_enquiry_events")
    op.drop_table("office_enquiries")
    op.drop_table("office_parent_links")
    op.drop_index("ix_office_learners_phone", table_name="office_learners")
    op.drop_index("ix_office_learners_name", table_name="office_learners")
    op.drop_table("office_learners")
    op.drop_table("office_settings")
