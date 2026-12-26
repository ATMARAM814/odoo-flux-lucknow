-- ============================================================================
-- FirstGear Driving School — Office Module (Atharv)
-- PostgreSQL Schema & Sample Demo Data (Matches server/features/office/models.py)
-- Note: All money columns are stored in integer PAISE (Rs. 450 = 45000 paise)
--       to avoid floating-point rounding bugs.
-- ============================================================================

-- 1. SCHOOL BILLING SETTINGS (GST %, inclusive/exclusive, default extra fee)
CREATE TABLE office_settings (
    id                        VARCHAR(32)  PRIMARY KEY DEFAULT 'default',
    gst_rate_bps              INTEGER      NOT NULL DEFAULT 1800,   -- 1800 bps = 18.00%
    gst_inclusive             BOOLEAN      NOT NULL DEFAULT FALSE,
    extra_lesson_price_paise  INTEGER      NOT NULL DEFAULT 45000,  -- Rs. 450
    school_name               VARCHAR(120) NOT NULL DEFAULT 'FirstGear Driving School',
    school_address            VARCHAR(255) NOT NULL DEFAULT 'FC Road, Shivajinagar, Pune 411004',
    school_gstin              VARCHAR(32)  NOT NULL DEFAULT '27AABCF1234D1Z5',
    updated_at                TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

-- 2. LEARNERS / STUDENTS (One permanent ID per student: L01, L02, ...)
CREATE TABLE office_learners (
    id                      VARCHAR(32)  PRIMARY KEY,
    name                    VARCHAR(160) NOT NULL,
    age                     INTEGER,
    phone                   VARCHAR(32)  NOT NULL,
    email                   VARCHAR(160),
    address                 TEXT,
    pickup_location         VARCHAR(255),
    preferred_time          VARCHAR(80),
    preferred_vehicle_type  VARCHAR(32),                           -- car | scooter
    instructor_preference   VARCHAR(64),                           -- any | woman | I02
    has_ll                  BOOLEAN      NOT NULL DEFAULT FALSE,
    ll_number               VARCHAR(64),
    has_dl                  BOOLEAN      NOT NULL DEFAULT FALSE,
    dl_number               VARCHAR(64),
    document_status         VARCHAR(32)  NOT NULL DEFAULT 'missing', -- missing | partial | received | verified
    guardian_name           VARCHAR(160),
    guardian_phone          VARCHAR(32),
    notes                   TEXT,
    created_at              TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    updated_at              TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);
CREATE INDEX ix_office_learners_name  ON office_learners(name);
CREATE INDEX ix_office_learners_phone ON office_learners(phone);

-- 3. PARENT LINKS (Controls which parent account can view which student)
CREATE TABLE office_parent_links (
    id                  VARCHAR(32)  PRIMARY KEY,
    parent_user_id      VARCHAR(64)  NOT NULL,
    learner_id          VARCHAR(32)  NOT NULL REFERENCES office_learners(id) ON DELETE CASCADE,
    parent_name         VARCHAR(160) NOT NULL DEFAULT '',
    parent_phone        VARCHAR(32),
    relationship_label  VARCHAR(64)  NOT NULL DEFAULT 'Guardian',
    verified            BOOLEAN      NOT NULL DEFAULT TRUE,
    created_at          TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_office_parent_learner UNIQUE (parent_user_id, learner_id)
);

-- 4. ENQUIRIES / CRM LEADS (Calls, Walk-ins, WhatsApp)
CREATE TABLE office_enquiries (
    id                       VARCHAR(32)  PRIMARY KEY,
    learner_id               VARCHAR(32)  REFERENCES office_learners(id) ON DELETE SET NULL,
    source                   VARCHAR(32)  NOT NULL,                -- call | walk_in | whatsapp
    stage                    VARCHAR(32)  NOT NULL DEFAULT 'new',  -- new | contacted | trial_requested | trial_completed | converted | closed
    student_name             VARCHAR(160) NOT NULL,
    age                      INTEGER,
    phone                    VARCHAR(32)  NOT NULL,
    email                    VARCHAR(160),
    address                  TEXT,
    preferred_vehicle_type   VARCHAR(32)  NOT NULL DEFAULT 'car',
    has_ll                   BOOLEAN      NOT NULL DEFAULT FALSE,
    ll_status                VARCHAR(64),
    preferred_lesson_time    VARCHAR(80),
    pickup_location          VARCHAR(255),
    instructor_preference    VARCHAR(64),
    trial_required           BOOLEAN      NOT NULL DEFAULT FALSE,
    trial_booking_id         VARCHAR(64),                          -- Saved from Rutraj's Operations API
    trial_notes              TEXT,
    follow_up_date           DATE,
    enquiry_date             DATE         NOT NULL,
    notes                    TEXT,
    converted_enrollment_id  VARCHAR(32),
    created_at               TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    updated_at               TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

-- 5. ENQUIRY HISTORY LOG (Audit trail of every stage change)
CREATE TABLE office_enquiry_events (
    id             VARCHAR(32) PRIMARY KEY,
    enquiry_id     VARCHAR(32) NOT NULL REFERENCES office_enquiries(id) ON DELETE CASCADE,
    event_type     VARCHAR(64) NOT NULL,
    from_stage     VARCHAR(32),
    to_stage       VARCHAR(32),
    note           TEXT,
    actor_user_id  VARCHAR(64),
    created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 6. COURSES CATALOGUE 
CREATE TABLE office_courses (
    id                           VARCHAR(32)  PRIMARY KEY,
    code                         VARCHAR(32)  NOT NULL UNIQUE,
    name                         VARCHAR(120) NOT NULL,
    description                  TEXT         NOT NULL DEFAULT '',
    vehicle_type                 VARCHAR(32)  NOT NULL,
    price_paise                  INTEGER      NOT NULL CHECK (price_paise >= 0),
    included_lessons             INTEGER      NOT NULL DEFAULT 0,
    duration_min                 INTEGER      NOT NULL CHECK (duration_min > 0),
    simulator_count              INTEGER      NOT NULL DEFAULT 0,
    includes_home_pickup         BOOLEAN      NOT NULL DEFAULT FALSE,
    includes_theory              BOOLEAN      NOT NULL DEFAULT FALSE,
    includes_licence_assistance  BOOLEAN      NOT NULL DEFAULT FALSE,
    includes_rto_booking         BOOLEAN      NOT NULL DEFAULT FALSE,
    includes_test_car            BOOLEAN      NOT NULL DEFAULT FALSE,
    requires_existing_licence    BOOLEAN      NOT NULL DEFAULT FALSE,
    is_pay_per_lesson            BOOLEAN      NOT NULL DEFAULT FALSE,
    extra_price_paise            INTEGER      NOT NULL DEFAULT 45000 CHECK (extra_price_paise >= 0),
    is_active                    BOOLEAN      NOT NULL DEFAULT TRUE,
    created_at                   TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    updated_at                   TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

-- 7. ENROLLMENTS (Snapshots course price & rules at joining time!)
CREATE TABLE office_enrollments (
    id                                    VARCHAR(32)  PRIMARY KEY,
    learner_id                            VARCHAR(32)  NOT NULL REFERENCES office_learners(id) ON DELETE CASCADE,
    course_id                             VARCHAR(32)  NOT NULL REFERENCES office_courses(id) ON DELETE RESTRICT,
    source_enquiry_id                     VARCHAR(32)  REFERENCES office_enquiries(id) ON DELETE SET NULL,
    course_code                           VARCHAR(32)  NOT NULL,
    course_name_snapshot                  VARCHAR(120) NOT NULL,
    vehicle_type                          VARCHAR(32)  NOT NULL,
    price_paise_snapshot                  INTEGER      NOT NULL CHECK (price_paise_snapshot >= 0),
    included_lessons                      INTEGER      NOT NULL DEFAULT 0,
    duration_min                          INTEGER      NOT NULL,
    simulator_count                       INTEGER      NOT NULL DEFAULT 0,
    extra_price_paise                     INTEGER      NOT NULL DEFAULT 45000,
    includes_home_pickup_snapshot         BOOLEAN      NOT NULL DEFAULT FALSE,
    includes_theory_snapshot              BOOLEAN      NOT NULL DEFAULT FALSE,
    includes_licence_assistance_snapshot  BOOLEAN      NOT NULL DEFAULT FALSE,
    includes_rto_booking_snapshot         BOOLEAN      NOT NULL DEFAULT FALSE,
    includes_test_car_snapshot            BOOLEAN      NOT NULL DEFAULT FALSE,
    payment_plan                          VARCHAR(32)  NOT NULL DEFAULT 'half_split', -- full | half_split | installments
    status                                VARCHAR(32)  NOT NULL DEFAULT 'active',     -- active | completed | cancelled | paused
    enrolled_on                           DATE         NOT NULL,
    notes                                 TEXT,
    created_at                            TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    updated_at                            TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

-- 8. DOCUMENTS & DIGITAL SIGNATURES (Metadata in Postgres; files on private disk)
CREATE TABLE office_documents (
    id                  VARCHAR(32)  PRIMARY KEY,
    learner_id          VARCHAR(32)  NOT NULL REFERENCES office_learners(id) ON DELETE CASCADE,
    doc_type            VARCHAR(40)  NOT NULL, -- id_proof | address_proof | photo | existing_ll | existing_dl | enrollment_signature
    title               VARCHAR(160) NOT NULL DEFAULT '',
    status              VARCHAR(32)  NOT NULL DEFAULT 'received', -- missing | received | verified | rejected
    file_name           VARCHAR(255),
    mime_type           VARCHAR(120),
    size_bytes          INTEGER,
    storage_path        VARCHAR(500),
    signature_data_url  TEXT,                  -- Base64 PNG from HTML5 Signature Canvas
    signed_at           TIMESTAMPTZ,
    verified_by         VARCHAR(64),
    verified_at         TIMESTAMPTZ,
    notes               TEXT,
    created_at          TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

-- 9. INVOICES (Separates school charges, GST, and govt pass-through fees)
CREATE TABLE office_invoices (
    id              VARCHAR(32) PRIMARY KEY,
    invoice_number  VARCHAR(64) NOT NULL UNIQUE,
    learner_id      VARCHAR(32) NOT NULL REFERENCES office_learners(id) ON DELETE RESTRICT,
    enrollment_id   VARCHAR(32) REFERENCES office_enrollments(id) ON DELETE SET NULL,
    issue_date      DATE        NOT NULL,
    due_date        DATE,
    subtotal_paise  INTEGER     NOT NULL DEFAULT 0,
    discount_paise  INTEGER     NOT NULL DEFAULT 0,
    gst_rate_bps    INTEGER     NOT NULL DEFAULT 1800,
    gst_inclusive   BOOLEAN     NOT NULL DEFAULT FALSE,
    gst_paise       INTEGER     NOT NULL DEFAULT 0,
    govt_fee_paise  INTEGER     NOT NULL DEFAULT 0,
    total_paise     INTEGER     NOT NULL DEFAULT 0 CHECK (total_paise >= 0),
    paid_paise      INTEGER     NOT NULL DEFAULT 0 CHECK (paid_paise >= 0),
    due_paise       INTEGER     NOT NULL DEFAULT 0 CHECK (due_paise >= 0),
    status          VARCHAR(32) NOT NULL DEFAULT 'unpaid', -- unpaid | partial | paid | void
    notes           TEXT,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 10. INVOICE LINE ITEMS (UNIQUE source_lesson_id prevents double billing!)
CREATE TABLE office_invoice_items (
    id                VARCHAR(32)  PRIMARY KEY,
    invoice_id        VARCHAR(32)  NOT NULL REFERENCES office_invoices(id) ON DELETE CASCADE,
    category          VARCHAR(32)  NOT NULL, -- course | extra_lesson | refresher | licence_service | govt_fee
    description       VARCHAR(255) NOT NULL,
    quantity          INTEGER      NOT NULL DEFAULT 1 CHECK (quantity > 0),
    unit_price_paise  INTEGER      NOT NULL CHECK (unit_price_paise >= 0),
    amount_paise      INTEGER      NOT NULL CHECK (amount_paise >= 0),
    is_govt_fee       BOOLEAN      NOT NULL DEFAULT FALSE,
    is_taxable        BOOLEAN      NOT NULL DEFAULT TRUE,
    source_lesson_id  VARCHAR(64)  UNIQUE,   -- Imported from Rutraj's completed extra/refresher lessons
    course_code_ref   VARCHAR(32),
    created_at        TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

-- 11. PAYMENTS (CHECK > 0 blocks negatives; UNIQUE idempotency_key blocks duplicates)
CREATE TABLE office_payments (
    id               VARCHAR(32)  PRIMARY KEY,
    invoice_id       VARCHAR(32)  NOT NULL REFERENCES office_invoices(id) ON DELETE RESTRICT,
    learner_id       VARCHAR(32)  NOT NULL REFERENCES office_learners(id) ON DELETE RESTRICT,
    receipt_number   VARCHAR(64)  NOT NULL UNIQUE,
    amount_paise     INTEGER      NOT NULL CHECK (amount_paise > 0),
    method           VARCHAR(24)  NOT NULL, -- cash | upi | card
    reference        VARCHAR(120),
    received_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    recorded_by      VARCHAR(64)  NOT NULL,
    idempotency_key  VARCHAR(128) UNIQUE,
    notes            TEXT
);

-- 12. IDEMPOTENCY KEYS (Caches POST responses for safe retries)
CREATE TABLE office_idempotency_keys (
    id             VARCHAR(32)  PRIMARY KEY,
    key            VARCHAR(128) NOT NULL,
    method         VARCHAR(16)  NOT NULL,
    path           VARCHAR(255) NOT NULL,
    status_code    INTEGER      NOT NULL,
    response_json  TEXT         NOT NULL,
    created_at     TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX ix_office_idem_lookup ON office_idempotency_keys(key, method, path);


-- ============================================================================
-- SAMPLE SYNTHETIC DEMO DATA (Matches seed.py)
-- ============================================================================

INSERT INTO office_settings (id, gst_rate_bps, gst_inclusive, extra_lesson_price_paise)
VALUES ('default', 1800, FALSE, 45000);

INSERT INTO office_courses (id, code, name, vehicle_type, price_paise, included_lessons, duration_min, simulator_count, includes_home_pickup, includes_theory, includes_licence_assistance, requires_existing_licence, is_pay_per_lesson, extra_price_paise) VALUES
('TWO',      'TWO',      'Two-Wheeler',   'scooter',  350000, 10, 30, 0, FALSE, TRUE,  FALSE, FALSE, FALSE, 35000),
('CAR',      'CAR',      'Car Learner',   'car',      750000, 20, 45, 4, TRUE,  TRUE,  FALSE, FALSE, FALSE, 45000),
('CAR_PLUS', 'CAR_PLUS', 'Car + Licence', 'car',     1050000, 20, 45, 4, TRUE,  TRUE,  TRUE,  FALSE, FALSE, 45000),
('REFRESH',  'REFRESH',  'Refresher',     'car',       70000,  0, 60, 0, FALSE, FALSE, FALSE, TRUE,  TRUE,  70000);

INSERT INTO office_learners (id, name, age, phone, preferred_vehicle_type, has_ll, has_dl, document_status) VALUES
('L01', 'Rahul Sharma', 24, '9822011001', 'car',     TRUE,  FALSE, 'verified'),
('L02', 'Priya Nair',   20, '9822011002', 'scooter', FALSE, FALSE, 'received'),
('L03', 'Arjun Mehta',  27, '9822011003', 'car',     FALSE, FALSE, 'missing'),
('L04', 'Kavita Rao',   31, '9822011004', 'car',     FALSE, TRUE,  'verified');

INSERT INTO office_parent_links (id, parent_user_id, learner_id, parent_name, relationship_label, verified)
VALUES ('PL01', 'P01', 'L01', 'Rajesh Sharma', 'Father', TRUE);

INSERT INTO office_enquiries (id, learner_id, source, stage, student_name, phone, preferred_vehicle_type, enquiry_date) VALUES
('ENQ01', 'L01', 'walk_in',  'converted',       'Rahul Sharma', '9822011001', 'car',     CURRENT_DATE - 10),
('ENQ02', 'L02', 'call',     'converted',       'Priya Nair',   '9822011002', 'scooter', CURRENT_DATE - 8),
('ENQ03', 'L03', 'whatsapp', 'trial_completed', 'Arjun Mehta',  '9822011003', 'car',     CURRENT_DATE - 2),
('ENQ04', 'L04', 'call',     'converted',       'Kavita Rao',   '9822011004', 'car',     CURRENT_DATE - 6);

INSERT INTO office_enrollments (id, learner_id, course_id, source_enquiry_id, course_code, course_name_snapshot, vehicle_type, price_paise_snapshot, included_lessons, duration_min, simulator_count, includes_licence_assistance_snapshot, payment_plan, status, enrolled_on) VALUES
('E01', 'L01', 'CAR_PLUS', 'ENQ01', 'CAR_PLUS', 'Car + Licence', 'car',     1050000, 20, 45, 4, TRUE,  'half_split', 'active', CURRENT_DATE - 9),
('E02', 'L02', 'TWO',      'ENQ02', 'TWO',      'Two-Wheeler',   'scooter',  350000, 10, 30, 0, FALSE, 'full',       'active', CURRENT_DATE - 7);

-- L01 Invoice: Rs. 10,500 total, Rs. 5,250 paid, Rs. 5,250 pending
INSERT INTO office_invoices (id, invoice_number, learner_id, enrollment_id, issue_date, subtotal_paise, gst_rate_bps, gst_inclusive, gst_paise, govt_fee_paise, total_paise, paid_paise, due_paise, status)
VALUES ('INV01', 'FG/202612/0001', 'L01', 'E01', CURRENT_DATE - 9, 1050000, 0, FALSE, 0, 0, 1050000, 525000, 525000, 'partial');

INSERT INTO office_invoice_items (id, invoice_id, category, description, quantity, unit_price_paise, amount_paise, is_govt_fee, is_taxable, course_code_ref)
VALUES ('ITM01', 'INV01', 'course', 'Car + Licence (CAR_PLUS) - 20 lessons x 45 min', 1, 1050000, 1050000, FALSE, TRUE, 'CAR_PLUS');

INSERT INTO office_payments (id, invoice_id, learner_id, receipt_number, amount_paise, method, reference, recorded_by, idempotency_key)
VALUES ('PAY01', 'INV01', 'L01', 'RCP/202612/0001', 525000, 'upi', 'UPI/202612/FG001', 'U_STAFF', 'seed-pay-01');


-- ============================================================================
-- 3 USEFUL DEMO QUERIES TO SHOW YOUR TEACHER / EVALUATOR
-- ============================================================================

-- Q1: Who still owes fees? (in Rupees)
SELECT l.id, l.name, i.invoice_number,
       i.total_paise / 100.0 AS total_inr,
       i.paid_paise  / 100.0 AS paid_inr,
       i.due_paise   / 100.0 AS pending_inr
FROM office_invoices i
JOIN office_learners l ON l.id = i.learner_id
WHERE i.due_paise > 0;

-- Q2: Enquiry conversion rate (%)
SELECT COUNT(*) AS total_enquiries,
       COUNT(*) FILTER (WHERE stage = 'converted') AS converted,
       ROUND(100.0 * COUNT(*) FILTER (WHERE stage = 'converted') / NULLIF(COUNT(*), 0), 1) AS conversion_percent
FROM office_enquiries;

-- Q3: Check which parent can access which learner
SELECT p.parent_user_id, p.parent_name, l.id AS learner_id, l.name AS learner_name
FROM office_parent_links p
JOIN office_learners l ON l.id = p.learner_id
WHERE p.verified = TRUE;
