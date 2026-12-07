-- Grant codes (GA-{FY}-{nnn}, and the older ZRY/GA/… kept in legacy_code) are
-- retired: a funding record is known by its fund profile code (FP-…) and the
-- agreement by its name. Dropping the columns also drops their unique key and index.
ALTER TABLE grant_agreement DROP COLUMN IF EXISTS grant_code;
ALTER TABLE grant_agreement DROP COLUMN IF EXISTS legacy_code;

-- Change history wrote the agreement as "GA-2026-27-021 · signed …"; read it as "Agreement · signed …".
UPDATE funding_change_log
   SET old_value = regexp_replace(old_value, '^(GA-[0-9]{4}-[0-9]{2}-[0-9]+|ZRY/GA/[0-9]{4}/[0-9]+)', 'Agreement')
 WHERE old_value ~ '^(GA-[0-9]{4}-[0-9]{2}-[0-9]+|ZRY/GA/[0-9]{4}/[0-9]+)';
UPDATE funding_change_log
   SET new_value = regexp_replace(new_value, '^(GA-[0-9]{4}-[0-9]{2}-[0-9]+|ZRY/GA/[0-9]{4}/[0-9]+)', 'Agreement')
 WHERE new_value ~ '^(GA-[0-9]{4}-[0-9]{2}-[0-9]+|ZRY/GA/[0-9]{4}/[0-9]+)';
