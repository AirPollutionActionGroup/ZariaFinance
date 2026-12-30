-- Groups and ledgers are now known only by their BIGINT id (from AuditEntity). Every column
-- that pointed at a group or ledger by its old text key ("code") is turned into a BIGINT
-- that references id, filled in by matching the old text against code. Then code goes.
--   account_group.parent_id, account_ledger.group_id           → account_group(id)
--   receipt / payment / contra_voucher.account_id,
--   receipt / payment / contra / journal_voucher_line.ledger_id → account_ledger(id)
-- Each column keeps its NOT NULL and its index. Built-in accounts are found by name from now on.

CREATE TEMP TABLE v162_ref (tbl TEXT, col TEXT, ref TEXT, not_null BOOLEAN, idx TEXT) ON COMMIT DROP;
INSERT INTO v162_ref VALUES
    ('account_group',        'parent_id',  'account_group',  FALSE, 'idx_account_group_parent'),
    ('account_ledger',       'group_id',   'account_group',  FALSE, 'idx_account_ledger_group'),
    ('receipt_voucher',      'account_id', 'account_ledger', TRUE,  'idx_receipt_voucher_account'),
    ('payment_voucher',      'account_id', 'account_ledger', TRUE,  'idx_payment_voucher_account'),
    ('contra_voucher',       'account_id', 'account_ledger', TRUE,  'idx_contra_voucher_account'),
    ('receipt_voucher_line', 'ledger_id',  'account_ledger', TRUE,  'idx_receipt_voucher_line_ledger'),
    ('payment_voucher_line', 'ledger_id',  'account_ledger', TRUE,  'idx_payment_voucher_line_ledger'),
    ('contra_voucher_line',  'ledger_id',  'account_ledger', TRUE,  'idx_contra_voucher_line_ledger'),
    ('journal_voucher_line', 'ledger_id',  'account_ledger', TRUE,  'idx_journal_voucher_line_ledger');

DO $$
DECLARE
    r RECORD;
    missing BIGINT;
BEGIN
    FOR r IN SELECT * FROM v162_ref LOOP
        -- 1. The new BIGINT column, filled from the text key.
        EXECUTE format('ALTER TABLE %I ADD COLUMN %I BIGINT', r.tbl, r.col || '_new');
        EXECUTE format('UPDATE %I t SET %I = x.id FROM %I x WHERE x.code = t.%I',
                       r.tbl, r.col || '_new', r.ref, r.col);
        -- Every old value must have found its account.
        EXECUTE format('SELECT count(*) FROM %I WHERE %I IS NOT NULL AND %I IS NULL',
                       r.tbl, r.col, r.col || '_new') INTO missing;
        IF missing > 0 THEN
            RAISE EXCEPTION 'V162: % rows of %.% point at no %', missing, r.tbl, r.col, r.ref;
        END IF;
        -- 2. Swap it in (dropping the old column drops its foreign key and index).
        EXECUTE format('ALTER TABLE %I DROP COLUMN %I', r.tbl, r.col);
        EXECUTE format('ALTER TABLE %I RENAME COLUMN %I TO %I', r.tbl, r.col || '_new', r.col);
        IF r.not_null THEN
            EXECUTE format('ALTER TABLE %I ALTER COLUMN %I SET NOT NULL', r.tbl, r.col);
        END IF;
        EXECUTE format('ALTER TABLE %I ADD CONSTRAINT %I FOREIGN KEY (%I) REFERENCES %I (id)',
                       r.tbl, 'fk_' || r.tbl || '_' || r.col, r.col, r.ref);
        EXECUTE format('CREATE INDEX %I ON %I (%I)', r.idx, r.tbl, r.col);
    END LOOP;

    IF (SELECT count(*) FROM pg_constraint
        WHERE contype = 'f' AND confrelid IN ('account_group'::regclass, 'account_ledger'::regclass)) <> 9 THEN
        RAISE EXCEPTION 'V162: expected 9 foreign keys to account_group / account_ledger';
    END IF;
END $$;

-- 3. The text key is no longer used.
ALTER TABLE account_group DROP COLUMN code;
ALTER TABLE account_ledger DROP COLUMN code;
