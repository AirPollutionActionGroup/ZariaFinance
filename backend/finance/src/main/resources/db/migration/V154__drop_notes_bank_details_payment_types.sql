-- Credit notes, debit notes, bank details and payment types are removed from the app,
-- together with the old Tally import's ledger mappings and the debit-note fund
-- suggestion weights. Money in and out is now recorded as vouchers.
-- Their data is dropped with the tables.
DROP TABLE IF EXISTS credit_note CASCADE;
DROP TABLE IF EXISTS debit_note CASCADE;
DROP TABLE IF EXISTS tally_ledger_mapping CASCADE;
DROP TABLE IF EXISTS fund_suggestion_weights CASCADE;
DROP TABLE IF EXISTS payment_type_ledger CASCADE;
DROP TABLE IF EXISTS payment_type_group CASCADE;
DROP TABLE IF EXISTS bank_details CASCADE;
