-- Grant codes (GA-…) are no longer shown anywhere. Debit and credit notes kept the
-- grant's code as its display name; show the agreement's name instead. grant_ref
-- (the grant's id) is unchanged, so the link itself is untouched.
UPDATE debit_note n
   SET grant_name = COALESCE(NULLIF(TRIM(g.agreement_name), ''), 'Grant agreement')
  FROM grant_agreement g
 WHERE n.grant_ref = g.id::text;

UPDATE credit_note n
   SET grant_name = COALESCE(NULLIF(TRIM(g.agreement_name), ''), 'Grant agreement')
  FROM grant_agreement g
 WHERE n.grant_ref = g.id::text;
