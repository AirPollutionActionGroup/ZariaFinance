-- A receipt now keeps its own book (LC or FC), like a payment: the form asks for it, and the account,
-- ledgers and donor must be in that book. Mapped to the ContributionType enum, stored as its name.
-- Existing receipts take the book of their cash / bank account.

ALTER TABLE receipt_voucher ADD COLUMN book VARCHAR(255);

UPDATE receipt_voucher r
SET book = a.book
FROM account_ledger a
WHERE a.id = r.account_id AND a.book IN ('LC', 'FC');

-- An account kept in both books (the built-in Cash) can't tell the book: stop rather than guess.
DO $$
DECLARE bad INTEGER;
BEGIN
    SELECT count(*) INTO bad FROM receipt_voucher WHERE book IS NULL;
    IF bad > 0 THEN
        RAISE EXCEPTION 'V167: % receipt(s) are on an account in both books; set their book by hand first', bad;
    END IF;
END $$;

ALTER TABLE receipt_voucher
    ALTER COLUMN book SET NOT NULL,
    ADD CONSTRAINT chk_receipt_voucher_book CHECK (book IN ('LC', 'FC'));
