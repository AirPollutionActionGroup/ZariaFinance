-- donor_mapping was never used: no repository, service or API read or wrote it, and it held no rows.
-- A donor's identity is its donor_master.donor_code, which imports set or generate.
DROP TABLE IF EXISTS donor_mapping;
