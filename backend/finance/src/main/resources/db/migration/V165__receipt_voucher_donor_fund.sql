-- Receipt funding: the JSON text column becomes two real columns, each a foreign key.
-- Donor and fund names are read from their own tables, not copied onto the receipt.
-- Receipts never stored a tranche (their config has no disbursement), so none is kept.

ALTER TABLE receipt_voucher
    ADD COLUMN donor_id BIGINT,
    ADD COLUMN fund_id  BIGINT;

UPDATE receipt_voucher SET
    donor_id = CASE WHEN funding::jsonb ->> 'donorId' ~ '^[0-9]{1,18}$'
                    THEN (funding::jsonb ->> 'donorId')::bigint END,
    fund_id  = CASE WHEN funding::jsonb ->> 'fundId' ~ '^[0-9]{1,18}$'
                    THEN (funding::jsonb ->> 'fundId')::bigint END
WHERE funding IS NOT NULL AND funding <> '';

-- Stop if any saved id points at a donor or fund that is not there (nothing is dropped silently).
DO $$
DECLARE bad INTEGER;
BEGIN
    SELECT count(*) INTO bad FROM receipt_voucher r
    WHERE (r.donor_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM donor_master d WHERE d.id = r.donor_id))
       OR (r.fund_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM donor_fund_profile p WHERE p.id = r.fund_id));
    IF bad > 0 THEN
        RAISE EXCEPTION 'V165: % receipt(s) name a donor or fund that does not exist', bad;
    END IF;
END $$;

ALTER TABLE receipt_voucher
    ADD CONSTRAINT fk_receipt_voucher_donor FOREIGN KEY (donor_id) REFERENCES donor_master (id),
    ADD CONSTRAINT fk_receipt_voucher_fund  FOREIGN KEY (fund_id)  REFERENCES donor_fund_profile (id),
    -- A fund is only chosen after its donor.
    ADD CONSTRAINT chk_receipt_voucher_fund_needs_donor CHECK (fund_id IS NULL OR donor_id IS NOT NULL);

CREATE INDEX idx_receipt_voucher_donor ON receipt_voucher (donor_id);
CREATE INDEX idx_receipt_voucher_fund  ON receipt_voucher (fund_id);

ALTER TABLE receipt_voucher DROP COLUMN funding;
