-- One funding record, one row: the signed agreement moves into donor_fund_profile.
-- A profile backs at most one agreement (uq_grant_fund_profile) and shares its donor,
-- so the agreement's own donor_id, id and audit columns go. A record's id is its
-- fund profile's id everywhere already (/funding/{id}).
--
-- The agreement columns are all NULL until an agreement is recorded ("Terms only").
-- agreement_amount keeps what the agreement committed: it follows the payment schedule
-- when there is one, and is the only amount for older records that have none.
-- is_active is dropped: it always mirrored agreement_status = 'ACTIVE'.

ALTER TABLE donor_fund_profile
    ADD COLUMN agreement_name          VARCHAR(255),
    ADD COLUMN agreement_date          DATE,
    ADD COLUMN agreement_start_date    DATE,
    ADD COLUMN agreement_end_date      DATE,
    ADD COLUMN agreement_amount        NUMERIC(15, 2),
    ADD COLUMN agreement_description   TEXT,
    ADD COLUMN agreement_document_path VARCHAR(500),
    ADD COLUMN agreement_status        VARCHAR(20),
    ADD COLUMN approval_status         INTEGER,
    ADD COLUMN approved_by             BIGINT,
    ADD COLUMN approval_date           TIMESTAMP,
    ADD COLUMN approval_remarks        TEXT;

UPDATE donor_fund_profile p
   SET agreement_name          = g.agreement_name,
       agreement_date          = g.agreement_date,
       agreement_start_date    = g.start_date,
       agreement_end_date      = g.end_date,
       agreement_amount        = g.total_grant_amount,
       agreement_description   = g.description,
       agreement_document_path = g.agreement_document_path,
       agreement_status        = g.grant_status,
       approval_status         = g.is_approved,
       approved_by             = g.approved_by,
       approval_date           = g.approval_date,
       approval_remarks        = g.approval_remarks
  FROM grant_agreement g
 WHERE g.fund_profile_id = p.id;

-- An agreement is all there or not at all; its values stay in range.
ALTER TABLE donor_fund_profile
    ADD CONSTRAINT chk_profile_agreement_complete CHECK (
        (agreement_name IS NULL AND agreement_date IS NULL AND agreement_start_date IS NULL
             AND agreement_end_date IS NULL AND agreement_status IS NULL AND approval_status IS NULL)
        OR (agreement_name IS NOT NULL AND agreement_date IS NOT NULL AND agreement_start_date IS NOT NULL
             AND agreement_end_date IS NOT NULL AND agreement_status IS NOT NULL AND approval_status IS NOT NULL)),
    ADD CONSTRAINT chk_profile_agreement_status
        CHECK (agreement_status IS NULL OR agreement_status IN ('ACTIVE', 'COMPLETED', 'CANCELLED')),
    ADD CONSTRAINT chk_profile_approval_status
        CHECK (approval_status IS NULL OR approval_status BETWEEN 1 AND 4),
    ADD CONSTRAINT chk_profile_agreement_amount
        CHECK (agreement_amount IS NULL OR agreement_amount > 0),
    ADD CONSTRAINT chk_profile_agreement_dates
        CHECK (agreement_end_date IS NULL OR agreement_end_date >= agreement_start_date);

CREATE INDEX idx_profile_agreement_status ON donor_fund_profile (agreement_status) WHERE agreement_status IS NOT NULL;

-- History rows pointed at the agreement as well as the record; the record is enough now.
ALTER TABLE funding_change_log DROP COLUMN IF EXISTS grant_id;

DROP TABLE grant_agreement;
