-- account_group.book / account_ledger.book are now mapped to the ContributionType enum
-- (stored as its name, 'LC' or 'FC'; NULL = built-in), sized like donor_master.book.
-- The values and their CHECK constraints stay as they are.
ALTER TABLE account_group ALTER COLUMN book TYPE VARCHAR(255);
ALTER TABLE account_ledger ALTER COLUMN book TYPE VARCHAR(255);
