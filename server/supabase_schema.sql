-- FirstGear Unified PostgreSQL Schema for Supabase

CREATE TABLE core_users (
	id VARCHAR(64) NOT NULL, 
	email VARCHAR(255) NOT NULL, 
	name VARCHAR(255) NOT NULL, 
	role VARCHAR(32) NOT NULL, 
	password_hash VARCHAR(255) NOT NULL, 
	learner_id VARCHAR(64), 
	instructor_id VARCHAR(64), 
	linked_learner_ids VARCHAR(500), 
	phone VARCHAR(32), 
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
	PRIMARY KEY (id)
);

CREATE INDEX ix_core_users_instructor_id ON core_users (instructor_id);

CREATE INDEX ix_core_users_id ON core_users (id);

CREATE UNIQUE INDEX ix_core_users_email ON core_users (email);

CREATE INDEX ix_core_users_learner_id ON core_users (learner_id);

CREATE INDEX ix_core_users_role ON core_users (role);

CREATE TABLE ops_instructors (
	id VARCHAR(32) NOT NULL, 
	name VARCHAR(120) NOT NULL, 
	phone VARCHAR(32) NOT NULL, 
	email VARCHAR(120), 
	gender VARCHAR(16) NOT NULL, 
	qualifications VARCHAR(255) NOT NULL, 
	experience_years INTEGER NOT NULL, 
	vehicle_types JSON NOT NULL, 
	hourly_rate_paise INTEGER NOT NULL, 
	status VARCHAR(24) NOT NULL, 
	bio TEXT, 
	created_at TIMESTAMP WITHOUT TIME ZONE NOT NULL, 
	PRIMARY KEY (id)
);

CREATE TABLE ops_disruption_events (
	id VARCHAR(64) NOT NULL, 
	idempotency_key VARCHAR(128) NOT NULL, 
	disruption_type VARCHAR(32) NOT NULL, 
	target_id VARCHAR(32) NOT NULL, 
	start_dt TIMESTAMP WITHOUT TIME ZONE NOT NULL, 
	end_dt TIMESTAMP WITHOUT TIME ZONE NOT NULL, 
	reason TEXT, 
	summary_json JSON NOT NULL, 
	processed_at TIMESTAMP WITHOUT TIME ZONE NOT NULL, 
	PRIMARY KEY (id)
);

CREATE UNIQUE INDEX ix_ops_disruption_events_idempotency_key ON ops_disruption_events (idempotency_key);

CREATE INDEX ix_ops_disruption_events_target_id ON ops_disruption_events (target_id);

CREATE TABLE ops_idempotency_records (
	id VARCHAR(64) NOT NULL, 
	key VARCHAR(128) NOT NULL, 
	endpoint VARCHAR(128) NOT NULL, 
	response_status INTEGER NOT NULL, 
	response_body JSON NOT NULL, 
	created_at TIMESTAMP WITHOUT TIME ZONE NOT NULL, 
	PRIMARY KEY (id)
);

CREATE UNIQUE INDEX ix_ops_idempotency_records_key ON ops_idempotency_records (key);

CREATE TABLE support_vehicles (
	id VARCHAR(32) NOT NULL, 
	registration_number VARCHAR(32) NOT NULL, 
	vehicle_type VARCHAR(16) NOT NULL, 
	manufacturer VARCHAR(64) NOT NULL, 
	model VARCHAR(64) NOT NULL, 
	dual_control BOOLEAN NOT NULL, 
	condition VARCHAR(32) NOT NULL, 
	status VARCHAR(32) NOT NULL, 
	insurance_provider VARCHAR(128), 
	insurance_policy_no VARCHAR(64), 
	insurance_expiry DATE, 
	next_service_date DATE, 
	odometer_km INTEGER NOT NULL, 
	notes TEXT, 
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
	updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
	PRIMARY KEY (id)
);

CREATE UNIQUE INDEX ix_support_vehicles_registration_number ON support_vehicles (registration_number);

CREATE INDEX ix_support_vehicles_vehicle_type ON support_vehicles (vehicle_type);

CREATE INDEX ix_support_vehicles_id ON support_vehicles (id);

CREATE INDEX ix_support_vehicles_status ON support_vehicles (status);

CREATE TABLE support_licence_cases (
	id VARCHAR(64) NOT NULL, 
	learner_id VARCHAR(64) NOT NULL, 
	stage VARCHAR(48) NOT NULL, 
	is_existing_ll_holder BOOLEAN NOT NULL, 
	ll_number VARCHAR(64), 
	ll_issue_date DATE, 
	ll_recorded_expiry_date DATE, 
	ll_test_date DATE, 
	rto_reference VARCHAR(64), 
	permanent_licence_number VARCHAR(64), 
	permanent_issue_date DATE, 
	practised_vehicle_id VARCHAR(32), 
	next_test_date DATE, 
	notes TEXT, 
	updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
	PRIMARY KEY (id)
);

CREATE UNIQUE INDEX ix_support_licence_cases_learner_id ON support_licence_cases (learner_id);

CREATE INDEX ix_support_licence_cases_stage ON support_licence_cases (stage);

CREATE INDEX ix_support_licence_cases_id ON support_licence_cases (id);

CREATE TABLE support_mock_questions (
	id VARCHAR(64) NOT NULL, 
	category VARCHAR(48) NOT NULL, 
	question_text TEXT NOT NULL, 
	sign_code VARCHAR(48), 
	options_json TEXT NOT NULL, 
	correct_index INTEGER NOT NULL, 
	explanation TEXT NOT NULL, 
	is_active BOOLEAN NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
	PRIMARY KEY (id)
);

CREATE INDEX ix_support_mock_questions_id ON support_mock_questions (id);

CREATE INDEX ix_support_mock_questions_category ON support_mock_questions (category);

CREATE TABLE support_mock_attempts (
	id VARCHAR(64) NOT NULL, 
	learner_id VARCHAR(64) NOT NULL, 
	total_questions INTEGER NOT NULL, 
	correct_count INTEGER NOT NULL, 
	score_percent INTEGER NOT NULL, 
	passed_threshold BOOLEAN NOT NULL, 
	threshold_used INTEGER NOT NULL, 
	category_breakdown_json TEXT NOT NULL, 
	answers_json TEXT NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
	PRIMARY KEY (id)
);

CREATE INDEX ix_support_mock_attempts_learner_id ON support_mock_attempts (learner_id);

CREATE INDEX ix_support_mock_attempts_id ON support_mock_attempts (id);

CREATE TABLE support_notifications (
	id VARCHAR(64) NOT NULL, 
	dedupe_key VARCHAR(160) NOT NULL, 
	recipient_user_id VARCHAR(64), 
	recipient_role VARCHAR(32), 
	learner_id VARCHAR(64), 
	notification_type VARCHAR(48) NOT NULL, 
	title VARCHAR(160) NOT NULL, 
	message TEXT NOT NULL, 
	source_id VARCHAR(64), 
	due_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	is_read BOOLEAN NOT NULL, 
	is_cancelled BOOLEAN NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
	PRIMARY KEY (id)
);

CREATE INDEX ix_support_notifications_notification_type ON support_notifications (notification_type);

CREATE INDEX ix_support_notifications_is_read ON support_notifications (is_read);

CREATE INDEX ix_support_notifications_is_cancelled ON support_notifications (is_cancelled);

CREATE INDEX ix_support_notifications_recipient_role ON support_notifications (recipient_role);

CREATE INDEX ix_support_notifications_recipient_user_id ON support_notifications (recipient_user_id);

CREATE INDEX ix_support_notifications_due_at ON support_notifications (due_at);

CREATE UNIQUE INDEX ix_support_notifications_dedupe_key ON support_notifications (dedupe_key);

CREATE INDEX ix_support_notifications_id ON support_notifications (id);

CREATE INDEX ix_support_notifications_learner_id ON support_notifications (learner_id);

CREATE TABLE support_reviews (
	id VARCHAR(64) NOT NULL, 
	learner_id VARCHAR(64) NOT NULL, 
	attempt_id VARCHAR(64), 
	rating INTEGER NOT NULL, 
	comment TEXT, 
	next_course_interest VARCHAR(64), 
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
	PRIMARY KEY (id)
);

CREATE INDEX ix_support_reviews_learner_id ON support_reviews (learner_id);

CREATE INDEX ix_support_reviews_id ON support_reviews (id);

CREATE TABLE support_settings (
	key VARCHAR(64) NOT NULL, 
	value VARCHAR(255) NOT NULL, 
	description TEXT, 
	updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
	PRIMARY KEY (key)
);

CREATE TABLE ops_instructor_shifts (
	id VARCHAR(64) NOT NULL, 
	instructor_id VARCHAR(32) NOT NULL, 
	day_of_week INTEGER NOT NULL, 
	shift_type VARCHAR(16) NOT NULL, 
	start_time VARCHAR(5) NOT NULL, 
	end_time VARCHAR(5) NOT NULL, 
	is_active BOOLEAN NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(instructor_id) REFERENCES ops_instructors (id) ON DELETE CASCADE
);

CREATE INDEX ix_ops_shift_instructor_day ON ops_instructor_shifts (instructor_id, day_of_week);

CREATE INDEX ix_ops_instructor_shifts_instructor_id ON ops_instructor_shifts (instructor_id);

CREATE TABLE ops_instructor_leaves (
	id VARCHAR(64) NOT NULL, 
	instructor_id VARCHAR(32) NOT NULL, 
	leave_type VARCHAR(16) NOT NULL, 
	start_dt TIMESTAMP WITHOUT TIME ZONE NOT NULL, 
	end_dt TIMESTAMP WITHOUT TIME ZONE NOT NULL, 
	reason TEXT, 
	status VARCHAR(24) NOT NULL, 
	created_at TIMESTAMP WITHOUT TIME ZONE NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(instructor_id) REFERENCES ops_instructors (id) ON DELETE CASCADE
);

CREATE INDEX ix_ops_instructor_leaves_instructor_id ON ops_instructor_leaves (instructor_id);

CREATE INDEX ix_ops_leave_instructor_window ON ops_instructor_leaves (instructor_id, start_dt, end_dt);

CREATE TABLE ops_lessons (
	id VARCHAR(64) NOT NULL, 
	learner_id VARCHAR(32) NOT NULL, 
	enrollment_id VARCHAR(32), 
	instructor_id VARCHAR(32), 
	vehicle_id VARCHAR(32), 
	vehicle_type VARCHAR(16) NOT NULL, 
	kind VARCHAR(24) NOT NULL, 
	status VARCHAR(24) NOT NULL, 
	scheduled_start TIMESTAMP WITHOUT TIME ZONE NOT NULL, 
	scheduled_end TIMESTAMP WITHOUT TIME ZONE NOT NULL, 
	actual_start TIMESTAMP WITHOUT TIME ZONE, 
	actual_end TIMESTAMP WITHOUT TIME ZONE, 
	actual_minutes INTEGER, 
	attendance VARCHAR(16) NOT NULL, 
	driver_id VARCHAR(32), 
	pickup_required BOOLEAN NOT NULL, 
	pickup_address VARCHAR(255), 
	charge_paise INTEGER NOT NULL, 
	credit_consumed BOOLEAN NOT NULL, 
	billed_synced BOOLEAN NOT NULL, 
	billing_sync_ref VARCHAR(64), 
	cancel_reason VARCHAR(255), 
	cancelled_by VARCHAR(64), 
	cancelled_at TIMESTAMP WITHOUT TIME ZONE, 
	completed_by VARCHAR(64), 
	completed_at TIMESTAMP WITHOUT TIME ZONE, 
	disrupted_by_event_id VARCHAR(64), 
	notes TEXT, 
	idempotency_key VARCHAR(128), 
	reminder_dedupe_key VARCHAR(128), 
	created_at TIMESTAMP WITHOUT TIME ZONE NOT NULL, 
	updated_at TIMESTAMP WITHOUT TIME ZONE NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(instructor_id) REFERENCES ops_instructors (id), 
	UNIQUE (idempotency_key)
);

CREATE INDEX ix_ops_lessons_vehicle_id ON ops_lessons (vehicle_id);

CREATE INDEX ix_ops_lesson_learner_window ON ops_lessons (learner_id, scheduled_start, scheduled_end);

CREATE INDEX ix_ops_lessons_scheduled_start ON ops_lessons (scheduled_start);

CREATE INDEX ix_ops_lessons_learner_id ON ops_lessons (learner_id);

CREATE INDEX ix_ops_lessons_instructor_id ON ops_lessons (instructor_id);

CREATE INDEX ix_ops_lessons_scheduled_end ON ops_lessons (scheduled_end);

CREATE INDEX ix_ops_lesson_instructor_window ON ops_lessons (instructor_id, scheduled_start, scheduled_end);

CREATE INDEX ix_ops_lessons_enrollment_id ON ops_lessons (enrollment_id);

CREATE INDEX ix_ops_lessons_status ON ops_lessons (status);

CREATE INDEX ix_ops_lesson_vehicle_window ON ops_lessons (vehicle_id, scheduled_start, scheduled_end);

CREATE TABLE support_vehicle_documents (
	id VARCHAR(64) NOT NULL, 
	vehicle_id VARCHAR(32) NOT NULL, 
	doc_type VARCHAR(32) NOT NULL, 
	title VARCHAR(128) NOT NULL, 
	document_number VARCHAR(64), 
	issue_date DATE, 
	expiry_date DATE, 
	verification_status VARCHAR(32) NOT NULL, 
	file_name VARCHAR(255), 
	file_path VARCHAR(500), 
	mime_type VARCHAR(128), 
	is_synthetic BOOLEAN NOT NULL, 
	notes TEXT, 
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(vehicle_id) REFERENCES support_vehicles (id) ON DELETE CASCADE
);

CREATE INDEX ix_support_vehicle_documents_expiry_date ON support_vehicle_documents (expiry_date);

CREATE INDEX ix_support_vehicle_documents_id ON support_vehicle_documents (id);

CREATE INDEX ix_support_vehicle_documents_doc_type ON support_vehicle_documents (doc_type);

CREATE INDEX ix_support_vehicle_documents_vehicle_id ON support_vehicle_documents (vehicle_id);

CREATE TABLE support_maintenance_records (
	id VARCHAR(64) NOT NULL, 
	vehicle_id VARCHAR(32) NOT NULL, 
	maintenance_type VARCHAR(32) NOT NULL, 
	title VARCHAR(128) NOT NULL, 
	description TEXT, 
	status VARCHAR(32) NOT NULL, 
	scheduled_date DATE NOT NULL, 
	started_at TIMESTAMP WITH TIME ZONE, 
	completed_at TIMESTAMP WITH TIME ZONE, 
	next_service_date DATE, 
	cost_paise INTEGER NOT NULL, 
	downtime_hours FLOAT NOT NULL, 
	technician_name VARCHAR(128), 
	assigned_staff_id VARCHAR(64), 
	notes TEXT, 
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(vehicle_id) REFERENCES support_vehicles (id) ON DELETE CASCADE
);

CREATE INDEX ix_support_maintenance_records_status ON support_maintenance_records (status);

CREATE INDEX ix_support_maintenance_records_id ON support_maintenance_records (id);

CREATE INDEX ix_support_maintenance_records_scheduled_date ON support_maintenance_records (scheduled_date);

CREATE INDEX ix_support_maintenance_records_vehicle_id ON support_maintenance_records (vehicle_id);

CREATE TABLE support_fuel_logs (
	id VARCHAR(64) NOT NULL, 
	vehicle_id VARCHAR(32) NOT NULL, 
	expense_category VARCHAR(32) NOT NULL, 
	entry_date DATE NOT NULL, 
	fuel_type VARCHAR(32), 
	quantity_litres FLOAT, 
	unit_price_paise INTEGER, 
	total_cost_paise INTEGER NOT NULL, 
	odometer_km INTEGER, 
	vendor VARCHAR(128), 
	notes TEXT, 
	recorded_by_user_id VARCHAR(64), 
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(vehicle_id) REFERENCES support_vehicles (id) ON DELETE CASCADE
);

CREATE INDEX ix_support_fuel_logs_entry_date ON support_fuel_logs (entry_date);

CREATE INDEX ix_support_fuel_logs_expense_category ON support_fuel_logs (expense_category);

CREATE INDEX ix_support_fuel_logs_id ON support_fuel_logs (id);

CREATE INDEX ix_support_fuel_logs_vehicle_id ON support_fuel_logs (vehicle_id);

CREATE TABLE support_vehicle_breakdowns (
	id VARCHAR(64) NOT NULL, 
	disruption_id VARCHAR(64) NOT NULL, 
	vehicle_id VARCHAR(32) NOT NULL, 
	reported_by_user_id VARCHAR(64) NOT NULL, 
	reported_by_name VARCHAR(128) NOT NULL, 
	reported_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	location VARCHAR(255) NOT NULL, 
	description TEXT NOT NULL, 
	severity VARCHAR(16) NOT NULL, 
	repair_status VARCHAR(32) NOT NULL, 
	disruption_sync_status VARCHAR(32) NOT NULL, 
	reassigned_json TEXT, 
	needs_rebooking_json TEXT, 
	repair_notes TEXT, 
	repaired_at TIMESTAMP WITH TIME ZONE, 
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(vehicle_id) REFERENCES support_vehicles (id) ON DELETE CASCADE
);

CREATE INDEX ix_support_vehicle_breakdowns_vehicle_id ON support_vehicle_breakdowns (vehicle_id);

CREATE INDEX ix_support_vehicle_breakdowns_id ON support_vehicle_breakdowns (id);

CREATE INDEX ix_support_vehicle_breakdowns_repair_status ON support_vehicle_breakdowns (repair_status);

CREATE INDEX ix_support_vehicle_breakdowns_reported_at ON support_vehicle_breakdowns (reported_at);

CREATE UNIQUE INDEX ix_support_vehicle_breakdowns_disruption_id ON support_vehicle_breakdowns (disruption_id);

CREATE TABLE support_traffic_fines (
	id VARCHAR(64) NOT NULL, 
	vehicle_id VARCHAR(32) NOT NULL, 
	registration_number VARCHAR(32) NOT NULL, 
	fine_datetime TIMESTAMP WITH TIME ZONE NOT NULL, 
	reason VARCHAR(255) NOT NULL, 
	amount_paise INTEGER NOT NULL, 
	reference_number VARCHAR(64) NOT NULL, 
	status VARCHAR(32) NOT NULL, 
	document_name VARCHAR(255), 
	driver_lookup_status VARCHAR(32) NOT NULL, 
	matched_lesson_id VARCHAR(64), 
	matched_learner_id VARCHAR(64), 
	matched_learner_name VARCHAR(128), 
	matched_instructor_id VARCHAR(64), 
	matched_instructor_name VARCHAR(128), 
	actual_driver_id VARCHAR(64), 
	actual_driver_name VARCHAR(128), 
	needs_manual_review BOOLEAN NOT NULL, 
	review_notes TEXT, 
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(vehicle_id) REFERENCES support_vehicles (id) ON DELETE CASCADE
);

CREATE INDEX ix_support_traffic_fines_id ON support_traffic_fines (id);

CREATE UNIQUE INDEX ix_support_traffic_fines_reference_number ON support_traffic_fines (reference_number);

CREATE INDEX ix_support_traffic_fines_vehicle_id ON support_traffic_fines (vehicle_id);

CREATE INDEX ix_support_traffic_fines_fine_datetime ON support_traffic_fines (fine_datetime);

CREATE INDEX ix_support_traffic_fines_status ON support_traffic_fines (status);

CREATE TABLE support_driving_test_attempts (
	id VARCHAR(64) NOT NULL, 
	licence_case_id VARCHAR(64) NOT NULL, 
	learner_id VARCHAR(64) NOT NULL, 
	attempt_no INTEGER NOT NULL, 
	test_date DATE NOT NULL, 
	test_time VARCHAR(16), 
	rto_reference VARCHAR(64), 
	practised_vehicle_id VARCHAR(32), 
	reserved_vehicle_id VARCHAR(32), 
	vehicle_reservation_status VARCHAR(32) NOT NULL, 
	reservation_booking_id VARCHAR(64), 
	result VARCHAR(32) NOT NULL, 
	recommended_extra_lessons INTEGER NOT NULL, 
	recommended_next_course VARCHAR(64), 
	examiner_notes TEXT, 
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(licence_case_id) REFERENCES support_licence_cases (id) ON DELETE CASCADE
);

CREATE INDEX ix_support_driving_test_attempts_id ON support_driving_test_attempts (id);

CREATE INDEX ix_support_driving_test_attempts_learner_id ON support_driving_test_attempts (learner_id);

CREATE INDEX ix_support_driving_test_attempts_licence_case_id ON support_driving_test_attempts (licence_case_id);

CREATE INDEX ix_support_driving_test_attempts_test_date ON support_driving_test_attempts (test_date);

CREATE INDEX ix_support_driving_test_attempts_result ON support_driving_test_attempts (result);

CREATE TABLE ops_lesson_assignment_history (
	id VARCHAR(64) NOT NULL, 
	lesson_id VARCHAR(64) NOT NULL, 
	event_type VARCHAR(32) NOT NULL, 
	previous_instructor_id VARCHAR(32), 
	new_instructor_id VARCHAR(32), 
	previous_vehicle_id VARCHAR(32), 
	new_vehicle_id VARCHAR(32), 
	previous_start TIMESTAMP WITHOUT TIME ZONE, 
	previous_end TIMESTAMP WITHOUT TIME ZONE, 
	new_start TIMESTAMP WITHOUT TIME ZONE, 
	new_end TIMESTAMP WITHOUT TIME ZONE, 
	reason TEXT, 
	actor_user_id VARCHAR(64), 
	created_at TIMESTAMP WITHOUT TIME ZONE NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(lesson_id) REFERENCES ops_lessons (id) ON DELETE CASCADE
);

CREATE INDEX ix_ops_lesson_assignment_history_lesson_id ON ops_lesson_assignment_history (lesson_id);

CREATE TABLE ops_lesson_feedback (
	id VARCHAR(64) NOT NULL, 
	lesson_id VARCHAR(64) NOT NULL, 
	learner_id VARCHAR(32) NOT NULL, 
	instructor_id VARCHAR(32) NOT NULL, 
	topics_covered JSON NOT NULL, 
	strengths TEXT, 
	weaknesses TEXT, 
	mistakes TEXT, 
	feedback_text TEXT, 
	recommended_next_practice TEXT, 
	created_at TIMESTAMP WITHOUT TIME ZONE NOT NULL, 
	updated_at TIMESTAMP WITHOUT TIME ZONE NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(lesson_id) REFERENCES ops_lessons (id) ON DELETE CASCADE, 
	FOREIGN KEY(instructor_id) REFERENCES ops_instructors (id)
);

CREATE INDEX ix_ops_lesson_feedback_learner_id ON ops_lesson_feedback (learner_id);

CREATE UNIQUE INDEX ix_ops_lesson_feedback_lesson_id ON ops_lesson_feedback (lesson_id);

CREATE TABLE ops_skill_ratings (
	id VARCHAR(64) NOT NULL, 
	feedback_id VARCHAR(64) NOT NULL, 
	lesson_id VARCHAR(64) NOT NULL, 
	learner_id VARCHAR(32) NOT NULL, 
	skill_code VARCHAR(40) NOT NULL, 
	skill_label VARCHAR(80) NOT NULL, 
	vehicle_type VARCHAR(16) NOT NULL, 
	rating INTEGER NOT NULL, 
	practised BOOLEAN NOT NULL, 
	notes VARCHAR(255), 
	PRIMARY KEY (id), 
	CONSTRAINT uq_ops_skill_feedback_code UNIQUE (feedback_id, skill_code), 
	FOREIGN KEY(feedback_id) REFERENCES ops_lesson_feedback (id) ON DELETE CASCADE, 
	FOREIGN KEY(lesson_id) REFERENCES ops_lessons (id) ON DELETE CASCADE
);

CREATE INDEX ix_ops_skill_ratings_learner_id ON ops_skill_ratings (learner_id);

CREATE INDEX ix_ops_skill_ratings_lesson_id ON ops_skill_ratings (lesson_id);

CREATE INDEX ix_ops_skill_ratings_feedback_id ON ops_skill_ratings (feedback_id);

CREATE TABLE office_settings (
	id VARCHAR(32) NOT NULL, 
	gst_rate_bps INTEGER NOT NULL, 
	gst_inclusive BOOLEAN NOT NULL, 
	extra_lesson_price_paise INTEGER NOT NULL, 
	school_name VARCHAR(120) NOT NULL, 
	school_address VARCHAR(255) NOT NULL, 
	school_gstin VARCHAR(32) NOT NULL, 
	updated_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	PRIMARY KEY (id)
);

CREATE TABLE office_learners (
	id VARCHAR(32) NOT NULL, 
	name VARCHAR(160) NOT NULL, 
	age INTEGER, 
	phone VARCHAR(32) NOT NULL, 
	email VARCHAR(160), 
	address TEXT, 
	pickup_location VARCHAR(255), 
	preferred_time VARCHAR(80), 
	preferred_vehicle_type VARCHAR(32), 
	instructor_preference VARCHAR(64), 
	has_ll BOOLEAN NOT NULL, 
	ll_number VARCHAR(64), 
	has_dl BOOLEAN NOT NULL, 
	dl_number VARCHAR(64), 
	document_status VARCHAR(32) NOT NULL, 
	guardian_name VARCHAR(160), 
	guardian_phone VARCHAR(32), 
	notes TEXT, 
	created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	updated_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	PRIMARY KEY (id)
);

CREATE INDEX ix_office_learners_phone ON office_learners (phone);

CREATE INDEX ix_office_learners_name ON office_learners (name);

CREATE TABLE office_courses (
	id VARCHAR(32) NOT NULL, 
	code VARCHAR(32) NOT NULL, 
	name VARCHAR(120) NOT NULL, 
	description TEXT NOT NULL, 
	vehicle_type VARCHAR(32) NOT NULL, 
	price_paise INTEGER NOT NULL, 
	included_lessons INTEGER NOT NULL, 
	duration_min INTEGER NOT NULL, 
	simulator_count INTEGER NOT NULL, 
	includes_home_pickup BOOLEAN NOT NULL, 
	includes_theory BOOLEAN NOT NULL, 
	includes_licence_assistance BOOLEAN NOT NULL, 
	includes_rto_booking BOOLEAN NOT NULL, 
	includes_test_car BOOLEAN NOT NULL, 
	requires_existing_licence BOOLEAN NOT NULL, 
	is_pay_per_lesson BOOLEAN NOT NULL, 
	extra_price_paise INTEGER NOT NULL, 
	is_active BOOLEAN NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	updated_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	PRIMARY KEY (id), 
	CONSTRAINT ck_office_course_price_nonneg CHECK (price_paise >= 0), 
	CONSTRAINT ck_office_course_extra_nonneg CHECK (extra_price_paise >= 0), 
	CONSTRAINT ck_office_course_duration_pos CHECK (duration_min > 0)
);

CREATE UNIQUE INDEX ix_office_courses_code ON office_courses (code);

CREATE TABLE office_idempotency_keys (
	id VARCHAR(32) NOT NULL, 
	key VARCHAR(128) NOT NULL, 
	method VARCHAR(16) NOT NULL, 
	path VARCHAR(255) NOT NULL, 
	status_code INTEGER NOT NULL, 
	response_json TEXT NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	PRIMARY KEY (id)
);

CREATE UNIQUE INDEX ix_office_idem_lookup ON office_idempotency_keys (key, method, path);

CREATE TABLE office_parent_links (
	id VARCHAR(32) NOT NULL, 
	parent_user_id VARCHAR(64) NOT NULL, 
	learner_id VARCHAR(32) NOT NULL, 
	parent_name VARCHAR(160) NOT NULL, 
	parent_phone VARCHAR(32), 
	relationship_label VARCHAR(64) NOT NULL, 
	verified BOOLEAN NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	PRIMARY KEY (id), 
	CONSTRAINT uq_office_parent_learner UNIQUE (parent_user_id, learner_id), 
	FOREIGN KEY(learner_id) REFERENCES office_learners (id) ON DELETE CASCADE
);

CREATE INDEX ix_office_parent_links_parent_user_id ON office_parent_links (parent_user_id);

CREATE INDEX ix_office_parent_links_learner_id ON office_parent_links (learner_id);

CREATE TABLE office_enquiries (
	id VARCHAR(32) NOT NULL, 
	learner_id VARCHAR(32), 
	source VARCHAR(32) NOT NULL, 
	stage VARCHAR(32) NOT NULL, 
	student_name VARCHAR(160) NOT NULL, 
	age INTEGER, 
	phone VARCHAR(32) NOT NULL, 
	email VARCHAR(160), 
	address TEXT, 
	preferred_vehicle_type VARCHAR(32) NOT NULL, 
	has_ll BOOLEAN NOT NULL, 
	ll_status VARCHAR(64), 
	preferred_lesson_time VARCHAR(80), 
	pickup_location VARCHAR(255), 
	instructor_preference VARCHAR(64), 
	trial_required BOOLEAN NOT NULL, 
	trial_booking_id VARCHAR(64), 
	trial_notes TEXT, 
	follow_up_date DATE, 
	enquiry_date DATE NOT NULL, 
	notes TEXT, 
	converted_enrollment_id VARCHAR(32), 
	created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	updated_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(learner_id) REFERENCES office_learners (id) ON DELETE SET NULL
);

CREATE INDEX ix_office_enquiries_learner_id ON office_enquiries (learner_id);

CREATE INDEX ix_office_enquiries_enquiry_date ON office_enquiries (enquiry_date);

CREATE INDEX ix_office_enquiries_phone ON office_enquiries (phone);

CREATE INDEX ix_office_enquiries_follow_up_date ON office_enquiries (follow_up_date);

CREATE INDEX ix_office_enquiries_stage ON office_enquiries (stage);

CREATE TABLE office_documents (
	id VARCHAR(32) NOT NULL, 
	learner_id VARCHAR(32) NOT NULL, 
	doc_type VARCHAR(40) NOT NULL, 
	title VARCHAR(160) NOT NULL, 
	status VARCHAR(32) NOT NULL, 
	file_name VARCHAR(255), 
	mime_type VARCHAR(120), 
	size_bytes INTEGER, 
	storage_path VARCHAR(500), 
	signature_data_url TEXT, 
	signed_at TIMESTAMP WITH TIME ZONE, 
	verified_by VARCHAR(64), 
	verified_at TIMESTAMP WITH TIME ZONE, 
	notes TEXT, 
	created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	updated_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(learner_id) REFERENCES office_learners (id) ON DELETE CASCADE
);

CREATE INDEX ix_office_documents_learner_id ON office_documents (learner_id);

CREATE TABLE office_enquiry_events (
	id VARCHAR(32) NOT NULL, 
	enquiry_id VARCHAR(32) NOT NULL, 
	event_type VARCHAR(64) NOT NULL, 
	from_stage VARCHAR(32), 
	to_stage VARCHAR(32), 
	note TEXT, 
	actor_user_id VARCHAR(64), 
	created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(enquiry_id) REFERENCES office_enquiries (id) ON DELETE CASCADE
);

CREATE INDEX ix_office_enquiry_events_enquiry_id ON office_enquiry_events (enquiry_id);

CREATE TABLE office_enrollments (
	id VARCHAR(32) NOT NULL, 
	learner_id VARCHAR(32) NOT NULL, 
	course_id VARCHAR(32) NOT NULL, 
	source_enquiry_id VARCHAR(32), 
	course_code VARCHAR(32) NOT NULL, 
	course_name_snapshot VARCHAR(120) NOT NULL, 
	vehicle_type VARCHAR(32) NOT NULL, 
	price_paise_snapshot INTEGER NOT NULL, 
	included_lessons INTEGER NOT NULL, 
	duration_min INTEGER NOT NULL, 
	simulator_count INTEGER NOT NULL, 
	extra_price_paise INTEGER NOT NULL, 
	includes_home_pickup_snapshot BOOLEAN NOT NULL, 
	includes_theory_snapshot BOOLEAN NOT NULL, 
	includes_licence_assistance_snapshot BOOLEAN NOT NULL, 
	includes_rto_booking_snapshot BOOLEAN NOT NULL, 
	includes_test_car_snapshot BOOLEAN NOT NULL, 
	payment_plan VARCHAR(32) NOT NULL, 
	status VARCHAR(32) NOT NULL, 
	enrolled_on DATE NOT NULL, 
	notes TEXT, 
	created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	updated_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	PRIMARY KEY (id), 
	CONSTRAINT ck_office_enrollment_price_nonneg CHECK (price_paise_snapshot >= 0), 
	FOREIGN KEY(learner_id) REFERENCES office_learners (id) ON DELETE CASCADE, 
	FOREIGN KEY(course_id) REFERENCES office_courses (id) ON DELETE RESTRICT, 
	FOREIGN KEY(source_enquiry_id) REFERENCES office_enquiries (id) ON DELETE SET NULL
);

CREATE INDEX ix_office_enrollments_learner_id ON office_enrollments (learner_id);

CREATE TABLE office_invoices (
	id VARCHAR(32) NOT NULL, 
	invoice_number VARCHAR(64) NOT NULL, 
	learner_id VARCHAR(32) NOT NULL, 
	enrollment_id VARCHAR(32), 
	issue_date DATE NOT NULL, 
	due_date DATE, 
	subtotal_paise INTEGER NOT NULL, 
	discount_paise INTEGER NOT NULL, 
	gst_rate_bps INTEGER NOT NULL, 
	gst_inclusive BOOLEAN NOT NULL, 
	gst_paise INTEGER NOT NULL, 
	govt_fee_paise INTEGER NOT NULL, 
	total_paise INTEGER NOT NULL, 
	paid_paise INTEGER NOT NULL, 
	due_paise INTEGER NOT NULL, 
	status VARCHAR(32) NOT NULL, 
	notes TEXT, 
	created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	updated_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	PRIMARY KEY (id), 
	CONSTRAINT ck_office_inv_total_nonneg CHECK (total_paise >= 0), 
	CONSTRAINT ck_office_inv_paid_nonneg CHECK (paid_paise >= 0), 
	CONSTRAINT ck_office_inv_due_nonneg CHECK (due_paise >= 0), 
	FOREIGN KEY(learner_id) REFERENCES office_learners (id) ON DELETE RESTRICT, 
	FOREIGN KEY(enrollment_id) REFERENCES office_enrollments (id) ON DELETE SET NULL
);

CREATE UNIQUE INDEX ix_office_invoices_invoice_number ON office_invoices (invoice_number);

CREATE INDEX ix_office_invoices_learner_id ON office_invoices (learner_id);

CREATE INDEX ix_office_invoices_enrollment_id ON office_invoices (enrollment_id);

CREATE INDEX ix_office_invoices_issue_date ON office_invoices (issue_date);

CREATE TABLE office_invoice_items (
	id VARCHAR(32) NOT NULL, 
	invoice_id VARCHAR(32) NOT NULL, 
	category VARCHAR(32) NOT NULL, 
	description VARCHAR(255) NOT NULL, 
	quantity INTEGER NOT NULL, 
	unit_price_paise INTEGER NOT NULL, 
	amount_paise INTEGER NOT NULL, 
	is_govt_fee BOOLEAN NOT NULL, 
	is_taxable BOOLEAN NOT NULL, 
	source_lesson_id VARCHAR(64), 
	course_code_ref VARCHAR(32), 
	created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	PRIMARY KEY (id), 
	CONSTRAINT ck_office_item_qty_pos CHECK (quantity > 0), 
	CONSTRAINT ck_office_item_unit_nonneg CHECK (unit_price_paise >= 0), 
	CONSTRAINT ck_office_item_amt_nonneg CHECK (amount_paise >= 0), 
	CONSTRAINT uq_office_item_source_lesson UNIQUE (source_lesson_id), 
	FOREIGN KEY(invoice_id) REFERENCES office_invoices (id) ON DELETE CASCADE
);

CREATE INDEX ix_office_invoice_items_source_lesson_id ON office_invoice_items (source_lesson_id);

CREATE INDEX ix_office_invoice_items_invoice_id ON office_invoice_items (invoice_id);

CREATE TABLE office_payments (
	id VARCHAR(32) NOT NULL, 
	invoice_id VARCHAR(32) NOT NULL, 
	learner_id VARCHAR(32) NOT NULL, 
	receipt_number VARCHAR(64) NOT NULL, 
	amount_paise INTEGER NOT NULL, 
	method VARCHAR(24) NOT NULL, 
	reference VARCHAR(120), 
	received_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	recorded_by VARCHAR(64) NOT NULL, 
	idempotency_key VARCHAR(128), 
	notes TEXT, 
	PRIMARY KEY (id), 
	CONSTRAINT ck_office_payment_amt_pos CHECK (amount_paise > 0), 
	CONSTRAINT uq_office_payment_idem UNIQUE (idempotency_key), 
	FOREIGN KEY(invoice_id) REFERENCES office_invoices (id) ON DELETE RESTRICT, 
	FOREIGN KEY(learner_id) REFERENCES office_learners (id) ON DELETE RESTRICT, 
	UNIQUE (receipt_number)
);

CREATE INDEX ix_office_payments_learner_id ON office_payments (learner_id);

CREATE INDEX ix_office_payments_invoice_id ON office_payments (invoice_id);

CREATE INDEX ix_office_payments_received_at ON office_payments (received_at);
