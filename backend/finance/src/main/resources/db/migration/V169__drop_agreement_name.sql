-- The agreement name was generated (donor · purpose · FY) and never typed in;
-- screens show the record's purpose and FP code instead. Drop the column.
-- Backup of the dropped values: backend/agreement_name_backup_2026-12-29.csv.

ALTER TABLE donor_fund_profile DROP CONSTRAINT chk_profile_agreement_complete;

ALTER TABLE donor_fund_profile DROP COLUMN agreement_name;

-- An agreement is all there or not at all.
ALTER TABLE donor_fund_profile
    ADD CONSTRAINT chk_profile_agreement_complete CHECK (
        (agreement_date IS NULL AND agreement_start_date IS NULL
             AND agreement_end_date IS NULL AND agreement_status IS NULL AND approval_status IS NULL)
        OR (agreement_date IS NOT NULL AND agreement_start_date IS NOT NULL
             AND agreement_end_date IS NOT NULL AND agreement_status IS NOT NULL AND approval_status IS NOT NULL));
