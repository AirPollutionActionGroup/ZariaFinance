-- V157: user_register_new → user_register.
--
-- The old "users" table is gone (V155), so the extended registration table no
-- longer needs the "_new" suffix. A rename only: rows, ids and the foreign keys
-- pointing here (role_directory, notification, role_user_assignment, …) follow
-- the table automatically. Its own index, constraint and sequence names are
-- renamed too so nothing still says "_new".
ALTER TABLE user_register_new RENAME TO user_register;

ALTER SEQUENCE IF EXISTS user_register_new_id_seq RENAME TO user_register_id_seq;

ALTER TABLE user_register RENAME CONSTRAINT user_register_new_pkey TO user_register_pkey;
ALTER TABLE user_register RENAME CONSTRAINT user_register_new_email_id_key TO user_register_email_id_key;
ALTER TABLE user_register RENAME CONSTRAINT user_register_new_mobile_no_key TO user_register_mobile_no_key;
ALTER TABLE user_register RENAME CONSTRAINT user_register_new_username_key TO user_register_username_key;
ALTER TABLE user_register RENAME CONSTRAINT fk_user_register_new_organization TO fk_user_register_organization;
ALTER TABLE user_register RENAME CONSTRAINT fk_user_register_new_role TO fk_user_register_role;

ALTER INDEX IF EXISTS idx_user_register_new_email RENAME TO idx_user_register_email;
ALTER INDEX IF EXISTS idx_user_register_new_username RENAME TO idx_user_register_username;
ALTER INDEX IF EXISTS idx_user_register_new_role_id RENAME TO idx_user_register_role_id;
ALTER INDEX IF EXISTS idx_user_register_new_organization_id RENAME TO idx_user_register_organization_id;
