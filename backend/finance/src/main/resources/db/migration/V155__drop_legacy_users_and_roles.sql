-- The old registration (users, roles, /api/userRegister, /api/roles) is gone.
-- Sign-in and registration use user_register_new, so the role directory and
-- notifications now point at user_register_new instead of users.

ALTER TABLE role_directory DROP CONSTRAINT IF EXISTS fk_role_directory_primary;
ALTER TABLE role_directory DROP CONSTRAINT IF EXISTS fk_role_directory_deputy;
ALTER TABLE notification DROP CONSTRAINT IF EXISTS fk_notification_user;

-- Ids from the old users table mean nothing in user_register_new.
UPDATE role_directory SET primary_user_id = NULL
 WHERE primary_user_id IS NOT NULL AND primary_user_id NOT IN (SELECT id FROM user_register_new);
UPDATE role_directory SET deputy_user_id = NULL
 WHERE deputy_user_id IS NOT NULL AND deputy_user_id NOT IN (SELECT id FROM user_register_new);
DELETE FROM notification WHERE user_id NOT IN (SELECT id FROM user_register_new);

ALTER TABLE role_directory
    ADD CONSTRAINT fk_role_directory_primary FOREIGN KEY (primary_user_id) REFERENCES user_register_new (id);
ALTER TABLE role_directory
    ADD CONSTRAINT fk_role_directory_deputy FOREIGN KEY (deputy_user_id) REFERENCES user_register_new (id);
ALTER TABLE notification
    ADD CONSTRAINT fk_notification_user FOREIGN KEY (user_id) REFERENCES user_register_new (id) ON DELETE CASCADE;

DROP TABLE IF EXISTS roles CASCADE;
DROP TABLE IF EXISTS users CASCADE;
