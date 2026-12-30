-- payment_voucher.book / journal_voucher.book are now mapped to the ContributionType enum
-- (stored as its name, 'LC' or 'FC'), sized like account_group.book and donor_master.book.
-- The values and their CHECK constraints stay as they are.
ALTER TABLE payment_voucher ALTER COLUMN book TYPE VARCHAR(255);
ALTER TABLE journal_voucher ALTER COLUMN book TYPE VARCHAR(255);
