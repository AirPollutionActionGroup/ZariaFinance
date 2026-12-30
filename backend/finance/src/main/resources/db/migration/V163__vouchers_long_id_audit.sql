-- Vouchers move to the shared AuditEntity: a generated BIGINT id and the audit columns.
-- The four voucher tables draw their ids from one sequence, so an id is unique across
-- every type (/api/v1/vouchers/{id} finds a voucher without knowing its type). Existing
-- vouchers are numbered 1, 2, … in the order they were recorded. Lines, and a payment
-- line's link to the journal it pays, move to the new ids. updated_at is never empty
-- now (an unedited voucher gets its created_at); "edited" is told by updated_by.

CREATE SEQUENCE voucher_id_seq;

CREATE TEMP TABLE v163_id (tbl TEXT, old_id TEXT, new_id BIGINT) ON COMMIT DROP;
INSERT INTO v163_id
SELECT tbl, id, row_number() OVER (ORDER BY created_at, tbl, id)
FROM (SELECT 'receipt_voucher' AS tbl, id, created_at FROM receipt_voucher
      UNION ALL SELECT 'payment_voucher', id, created_at FROM payment_voucher
      UNION ALL SELECT 'contra_voucher', id, created_at FROM contra_voucher
      UNION ALL SELECT 'journal_voucher', id, created_at FROM journal_voucher) s;
SELECT setval('voucher_id_seq', COALESCE((SELECT max(new_id) FROM v163_id), 0) + 1, false);

-- 1. Foreign keys that point at a voucher go first (they come back on the new ids).
ALTER TABLE receipt_voucher_line DROP CONSTRAINT receipt_voucher_line_voucher_id_fkey;
ALTER TABLE payment_voucher_line DROP CONSTRAINT payment_voucher_line_voucher_id_fkey;
ALTER TABLE payment_voucher_line DROP CONSTRAINT payment_voucher_line_against_journal_id_fkey;
ALTER TABLE contra_voucher_line DROP CONSTRAINT contra_voucher_line_voucher_id_fkey;
ALTER TABLE journal_voucher_line DROP CONSTRAINT journal_voucher_line_voucher_id_fkey;

DO $$
DECLARE
    t TEXT;
    missing BIGINT;
BEGIN
    FOREACH t IN ARRAY ARRAY['receipt_voucher', 'payment_voucher', 'contra_voucher', 'journal_voucher'] LOOP
        -- 2. The header's new id, from the sequence's numbering above.
        EXECUTE format('ALTER TABLE %I ADD COLUMN id_new BIGINT', t);
        EXECUTE format('UPDATE %I v SET id_new = m.new_id FROM v163_id m WHERE m.tbl = %L AND m.old_id = v.id', t, t);
        -- 3. Its lines follow.
        EXECUTE format('ALTER TABLE %I ADD COLUMN voucher_id_new BIGINT', t || '_line');
        EXECUTE format('UPDATE %I l SET voucher_id_new = m.new_id FROM v163_id m WHERE m.tbl = %L AND m.old_id = l.voucher_id',
                       t || '_line', t);
        EXECUTE format('SELECT count(*) FROM %I WHERE voucher_id_new IS NULL', t || '_line') INTO missing;
        IF missing > 0 THEN
            RAISE EXCEPTION 'V163: % lines of % have no voucher', missing, t;
        END IF;
        -- 4. Swap them in.
        EXECUTE format('ALTER TABLE %I DROP COLUMN id', t);
        EXECUTE format('ALTER TABLE %I RENAME COLUMN id_new TO id', t);
        EXECUTE format('ALTER TABLE %I ALTER COLUMN id SET NOT NULL', t);
        EXECUTE format('ALTER TABLE %I ALTER COLUMN id SET DEFAULT nextval(''voucher_id_seq'')', t);
        EXECUTE format('ALTER TABLE %I ADD CONSTRAINT %I PRIMARY KEY (id)', t, t || '_pkey');
        EXECUTE format('ALTER TABLE %I DROP COLUMN voucher_id', t || '_line');
        EXECUTE format('ALTER TABLE %I RENAME COLUMN voucher_id_new TO voucher_id', t || '_line');
        EXECUTE format('ALTER TABLE %I ALTER COLUMN voucher_id SET NOT NULL', t || '_line');
        EXECUTE format('ALTER TABLE %I ADD CONSTRAINT %I FOREIGN KEY (voucher_id) REFERENCES %I (id) ON DELETE CASCADE',
                       t || '_line', t || '_line_voucher_id_fkey', t);
        -- 5. Audit columns as AuditEntity has them.
        EXECUTE format('UPDATE %I SET updated_at = created_at WHERE updated_at IS NULL', t);
        EXECUTE format('ALTER TABLE %I ALTER COLUMN updated_at SET NOT NULL', t);
        EXECUTE format('ALTER TABLE %I ALTER COLUMN updated_at SET DEFAULT CURRENT_TIMESTAMP', t);
    END LOOP;
END $$;

-- The indexes and keys that went with the old voucher_id columns.
CREATE INDEX idx_receipt_voucher_line_voucher ON receipt_voucher_line (voucher_id);
CREATE INDEX idx_payment_voucher_line_voucher ON payment_voucher_line (voucher_id);
CREATE INDEX idx_contra_voucher_line_voucher ON contra_voucher_line (voucher_id);
ALTER TABLE journal_voucher_line ADD CONSTRAINT uq_journal_voucher_line UNIQUE (voucher_id, line_id);

-- 6. A payment line's journal.
ALTER TABLE payment_voucher_line ADD COLUMN against_journal_id_new BIGINT;
UPDATE payment_voucher_line l SET against_journal_id_new = m.new_id
FROM v163_id m WHERE m.tbl = 'journal_voucher' AND m.old_id = l.against_journal_id;
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM payment_voucher_line WHERE against_journal_id IS NOT NULL AND against_journal_id_new IS NULL) THEN
        RAISE EXCEPTION 'V163: a payment line pays a journal that is not there';
    END IF;
END $$;
ALTER TABLE payment_voucher_line DROP COLUMN against_journal_id;
ALTER TABLE payment_voucher_line RENAME COLUMN against_journal_id_new TO against_journal_id;
ALTER TABLE payment_voucher_line ADD CONSTRAINT payment_voucher_line_against_journal_id_fkey
    FOREIGN KEY (against_journal_id) REFERENCES journal_voucher (id);
ALTER TABLE payment_voucher_line ADD CONSTRAINT chk_payment_voucher_line_against
    CHECK ((against_journal_id IS NULL) = (against_line_id IS NULL));
CREATE INDEX idx_payment_voucher_line_against ON payment_voucher_line (against_journal_id);
