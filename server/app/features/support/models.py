from sqlalchemy import (
    Boolean,
    Column,
    Date,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    String,
    Text,
    func,
)

from app.core.database import Base


# 1. Vehicles & Fleet Management
class Vehicle(Base):
    __tablename__ = "support_vehicles"

    id = Column(String(32), primary_key=True, index=True)  # e.g. V01..V12, S01..S06
    registration_number = Column(String(32), unique=True, nullable=False, index=True)
    vehicle_type = Column(String(16), nullable=False, index=True)  # car | scooter
    manufacturer = Column(String(64), nullable=False)
    model = Column(String(64), nullable=False)
    dual_control = Column(Boolean, default=False, nullable=False)
    condition = Column(String(32), default="good", nullable=False)  # excellent | good | fair | poor
    status = Column(String(32), default="available", nullable=False, index=True)  # available | in_use | under_maintenance | breakdown | inactive
    insurance_provider = Column(String(128), nullable=True)
    insurance_policy_no = Column(String(64), nullable=True)
    insurance_expiry = Column(Date, nullable=True)
    next_service_date = Column(Date, nullable=True)
    odometer_km = Column(Integer, default=0, nullable=False)
    notes = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False)


# 2. Vehicle Documents
class VehicleDocument(Base):
    __tablename__ = "support_vehicle_documents"

    id = Column(String(64), primary_key=True, index=True)
    vehicle_id = Column(String(32), ForeignKey("support_vehicles.id", ondelete="CASCADE"), nullable=False, index=True)
    doc_type = Column(String(32), nullable=False, index=True)  # rc | insurance | puc | permit | fitness
    title = Column(String(128), nullable=False)
    document_number = Column(String(64), nullable=True)
    issue_date = Column(Date, nullable=True)
    expiry_date = Column(Date, nullable=True, index=True)
    verification_status = Column(String(32), default="pending", nullable=False)  # pending | verified | rejected
    file_name = Column(String(255), nullable=True)
    file_path = Column(String(500), nullable=True)
    mime_type = Column(String(128), nullable=True)
    is_synthetic = Column(Boolean, default=True, nullable=False)
    notes = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)


# 3. Maintenance & Servicing
class MaintenanceRecord(Base):
    __tablename__ = "support_maintenance_records"

    id = Column(String(64), primary_key=True, index=True)
    vehicle_id = Column(String(32), ForeignKey("support_vehicles.id", ondelete="CASCADE"), nullable=False, index=True)
    maintenance_type = Column(String(32), nullable=False)  # scheduled_service | repair | inspection | tyre | battery
    title = Column(String(128), nullable=False)
    description = Column(Text, nullable=True)
    status = Column(String(32), default="scheduled", nullable=False, index=True)  # scheduled | in_progress | completed | cancelled
    scheduled_date = Column(Date, nullable=False, index=True)
    started_at = Column(DateTime(timezone=True), nullable=True)
    completed_at = Column(DateTime(timezone=True), nullable=True)
    next_service_date = Column(Date, nullable=True)
    cost_paise = Column(Integer, default=0, nullable=False)
    downtime_hours = Column(Float, default=0.0, nullable=False)
    technician_name = Column(String(128), nullable=True)
    assigned_staff_id = Column(String(64), nullable=True)
    notes = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)


# 4. Fuel & Other Vehicle Expenses
class FuelLog(Base):
    __tablename__ = "support_fuel_logs"

    id = Column(String(64), primary_key=True, index=True)
    vehicle_id = Column(String(32), ForeignKey("support_vehicles.id", ondelete="CASCADE"), nullable=False, index=True)
    expense_category = Column(String(32), default="fuel", nullable=False, index=True)  # fuel | repair | maintenance | wash | toll | other
    entry_date = Column(Date, nullable=False, index=True)
    fuel_type = Column(String(32), nullable=True)  # petrol | diesel | cng | ev
    quantity_litres = Column(Float, nullable=True)
    unit_price_paise = Column(Integer, nullable=True)
    total_cost_paise = Column(Integer, nullable=False)
    odometer_km = Column(Integer, nullable=True)
    vendor = Column(String(128), nullable=True)
    notes = Column(Text, nullable=True)
    recorded_by_user_id = Column(String(64), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)


# 5. Vehicle Breakdowns
class VehicleBreakdown(Base):
    __tablename__ = "support_vehicle_breakdowns"

    id = Column(String(64), primary_key=True, index=True)
    disruption_id = Column(String(64), unique=True, nullable=False, index=True)
    vehicle_id = Column(String(32), ForeignKey("support_vehicles.id", ondelete="CASCADE"), nullable=False, index=True)
    reported_by_user_id = Column(String(64), nullable=False)
    reported_by_name = Column(String(128), nullable=False)
    reported_at = Column(DateTime(timezone=True), nullable=False, index=True)
    location = Column(String(255), nullable=False)
    description = Column(Text, nullable=False)
    severity = Column(String(16), default="high", nullable=False)  # low | medium | high | critical
    repair_status = Column(String(32), default="reported", nullable=False, index=True)  # reported | in_repair | repaired | closed
    disruption_sync_status = Column(String(32), default="pending", nullable=False)  # pending | synced | failed
    reassigned_json = Column(Text, nullable=True)
    needs_rebooking_json = Column(Text, nullable=True)
    repair_notes = Column(Text, nullable=True)
    repaired_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)


# 6. Traffic Fines
class TrafficFine(Base):
    __tablename__ = "support_traffic_fines"

    id = Column(String(64), primary_key=True, index=True)
    vehicle_id = Column(String(32), ForeignKey("support_vehicles.id", ondelete="CASCADE"), nullable=False, index=True)
    registration_number = Column(String(32), nullable=False)
    fine_datetime = Column(DateTime(timezone=True), nullable=False, index=True)
    reason = Column(String(255), nullable=False)
    amount_paise = Column(Integer, nullable=False)
    reference_number = Column(String(64), unique=True, nullable=False, index=True)
    status = Column(String(32), default="unpaid", nullable=False, index=True)  # unpaid | disputed | paid | waived
    document_name = Column(String(255), nullable=True)
    driver_lookup_status = Column(String(32), default="unknown", nullable=False)  # matched | ambiguous | unknown
    matched_lesson_id = Column(String(64), nullable=True)
    matched_learner_id = Column(String(64), nullable=True)
    matched_learner_name = Column(String(128), nullable=True)
    matched_instructor_id = Column(String(64), nullable=True)
    matched_instructor_name = Column(String(128), nullable=True)
    actual_driver_id = Column(String(64), nullable=True)
    actual_driver_name = Column(String(128), nullable=True)
    needs_manual_review = Column(Boolean, default=True, nullable=False)
    review_notes = Column(Text, nullable=True)
    reported_by_user_id = Column(String(64), nullable=True, index=True)
    reported_by_name = Column(String(128), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)


# 7. Driving Licence Cases
class LicenceCase(Base):
    __tablename__ = "support_licence_cases"

    id = Column(String(64), primary_key=True, index=True)
    learner_id = Column(String(64), unique=True, nullable=False, index=True)
    stage = Column(String(48), default="documents_pending", nullable=False, index=True)
    is_existing_ll_holder = Column(Boolean, default=False, nullable=False)
    ll_number = Column(String(64), nullable=True)
    ll_issue_date = Column(Date, nullable=True)
    ll_recorded_expiry_date = Column(Date, nullable=True)
    ll_test_date = Column(Date, nullable=True)
    rto_reference = Column(String(64), nullable=True)
    permanent_licence_number = Column(String(64), nullable=True)
    permanent_issue_date = Column(Date, nullable=True)
    practised_vehicle_id = Column(String(32), nullable=True)
    next_test_date = Column(Date, nullable=True)
    notes = Column(Text, nullable=True)
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)


# 8. Driving Test Attempts (RTO)
class DrivingTestAttempt(Base):
    __tablename__ = "support_driving_test_attempts"

    id = Column(String(64), primary_key=True, index=True)
    licence_case_id = Column(String(64), ForeignKey("support_licence_cases.id", ondelete="CASCADE"), nullable=False, index=True)
    learner_id = Column(String(64), nullable=False, index=True)
    attempt_no = Column(Integer, nullable=False)
    test_date = Column(Date, nullable=False, index=True)
    test_time = Column(String(16), nullable=True)  # e.g. "10:00"
    rto_reference = Column(String(64), nullable=True)
    practised_vehicle_id = Column(String(32), nullable=True)
    reserved_vehicle_id = Column(String(32), nullable=True)
    vehicle_reservation_status = Column(String(32), default="pending", nullable=False)  # pending | confirmed | conflict | failed
    reservation_booking_id = Column(String(64), nullable=True)
    result = Column(String(32), default="scheduled", nullable=False, index=True)  # scheduled | passed | failed | missed | cancelled
    recommended_extra_lessons = Column(Integer, default=0, nullable=False)
    recommended_next_course = Column(String(64), nullable=True)
    examiner_notes = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)


# 9. Mock Test Questions
class MockQuestion(Base):
    __tablename__ = "support_mock_questions"

    id = Column(String(64), primary_key=True, index=True)
    category = Column(String(48), nullable=False, index=True)  # road_signs | traffic_rules | right_of_way | safety
    question_text = Column(Text, nullable=False)
    sign_code = Column(String(48), nullable=True)  # maps to inline SVG road sign illustration
    options_json = Column(Text, nullable=False)  # JSON array of strings
    correct_index = Column(Integer, nullable=False)
    explanation = Column(Text, nullable=False)
    is_active = Column(Boolean, default=True, nullable=False)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)


# 10. Mock Test Attempts
class MockAttempt(Base):
    __tablename__ = "support_mock_attempts"

    id = Column(String(64), primary_key=True, index=True)
    learner_id = Column(String(64), nullable=False, index=True)
    total_questions = Column(Integer, nullable=False)
    correct_count = Column(Integer, nullable=False)
    score_percent = Column(Integer, nullable=False)
    passed_threshold = Column(Boolean, nullable=False)
    threshold_used = Column(Integer, nullable=False)
    category_breakdown_json = Column(Text, nullable=False)
    answers_json = Column(Text, nullable=False)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)


# 11. Notifications / Alerts
class Notification(Base):
    __tablename__ = "support_notifications"

    id = Column(String(64), primary_key=True, index=True)
    dedupe_key = Column(String(160), unique=True, nullable=False, index=True)
    recipient_user_id = Column(String(64), nullable=True, index=True)
    recipient_role = Column(String(32), nullable=True, index=True)
    learner_id = Column(String(64), nullable=True, index=True)
    notification_type = Column(String(48), nullable=False, index=True)
    title = Column(String(160), nullable=False)
    message = Column(Text, nullable=False)
    source_id = Column(String(64), nullable=True)
    due_at = Column(DateTime(timezone=True), nullable=False, index=True)
    is_read = Column(Boolean, default=False, nullable=False, index=True)
    is_cancelled = Column(Boolean, default=False, nullable=False, index=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)


# 12. Reviews (post-pass feedback requests)
class LearnerReview(Base):
    __tablename__ = "support_reviews"

    id = Column(String(64), primary_key=True, index=True)
    learner_id = Column(String(64), nullable=False, index=True)
    attempt_id = Column(String(64), nullable=True)
    rating = Column(Integer, nullable=False)
    comment = Column(Text, nullable=True)
    next_course_interest = Column(String(64), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)


# 13. Scheduled Mock Tests (links office staff scheduling -> learner test taking)
class ScheduledMockTest(Base):
    __tablename__ = "support_scheduled_tests"

    id = Column(String(64), primary_key=True, index=True)
    learner_id = Column(String(64), nullable=False, index=True)
    learner_name = Column(String(128), nullable=False)
    test_type = Column(String(32), nullable=False, default="mcq")  # theory | mcq | road_signs
    scheduled_date = Column(Date, nullable=False, index=True)
    status = Column(String(32), nullable=False, default="scheduled", index=True)  # scheduled | completed | cancelled
    attempt_id = Column(String(64), nullable=True)
    score_percent = Column(Integer, nullable=True)
    notes = Column(Text, nullable=True)
    scheduled_by = Column(String(128), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)


# Config table for school rules (e.g., theory readiness threshold)
class SupportSetting(Base):
    __tablename__ = "support_settings"

    key = Column(String(64), primary_key=True)
    value = Column(String(255), nullable=False)
    description = Column(Text, nullable=True)
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False)
