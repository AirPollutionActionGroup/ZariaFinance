-- Fund profile codes move from FP-{calendar year}-{nnn} to
--   FPFC-{FY}-{nnn}  foreign contribution (FCRA / FC-book donor)
--   FPLC-{FY}-{nnn}  local contribution
-- FY is the Indian financial year the record was created in (Apr 2026–Mar 2027 → 2627).
-- Foreign and local share one counter per FY, so the number alone is unique.
-- Tranche codes ({profile code}-T{n}) and the change history follow.
-- Backup of the old → new codes: backend/profile_code_renumber_2026-12-29.csv.

CREATE TEMP TABLE profile_code_map AS
SELECT id, old_code,
       'FP' || kind || '-' || fy || '-' || lpad(row_number() OVER (PARTITION BY fy ORDER BY created_at, id)::text, 3, '0')
           AS new_code
  FROM (SELECT p.id, p.profile_code AS old_code, p.created_at,
               CASE WHEN COALESCE(d.fcra_applicable, FALSE) OR d.fund_source_domicile = 'FOREIGN'
                    THEN 'FC' ELSE 'LC' END AS kind,
               lpad((fy_start % 100)::text, 2, '0') || lpad(((fy_start + 1) % 100)::text, 2, '0') AS fy
          FROM donor_fund_profile p
          LEFT JOIN donor_master d ON d.id = p.donor_id
         CROSS JOIN LATERAL (SELECT EXTRACT(YEAR FROM p.created_at)::int
                                    - CASE WHEN EXTRACT(MONTH FROM p.created_at) < 4 THEN 1 ELSE 0 END
                                    AS fy_start) y
         WHERE p.profile_code ~ '^FP-[0-9]{4}-[0-9]+$') old;

UPDATE donor_fund_profile p
   SET profile_code = m.new_code
  FROM profile_code_map m
 WHERE p.id = m.id;

UPDATE donor_tranche_criterion t
   SET tranche_code = m.new_code || substr(t.tranche_code, length(m.old_code) + 1)
  FROM donor_disbursement_rule r
  JOIN profile_code_map m ON m.id = r.fund_profile_id
 WHERE t.disbursement_rule_id = r.id
   AND t.tranche_code LIKE m.old_code || '-%';

-- History lines that quote a code. (?![0-9]) keeps FP-2026-001 from matching FP-2026-0012.
DO $$
DECLARE m record;
BEGIN
    FOR m IN SELECT old_code, new_code FROM profile_code_map LOOP
        UPDATE funding_change_log
           SET old_value = regexp_replace(old_value, m.old_code || '(?![0-9])', m.new_code, 'g'),
               new_value = regexp_replace(new_value, m.old_code || '(?![0-9])', m.new_code, 'g')
         WHERE old_value ~ (m.old_code || '(?![0-9])') OR new_value ~ (m.old_code || '(?![0-9])');
    END LOOP;
END $$;

DROP TABLE profile_code_map;
