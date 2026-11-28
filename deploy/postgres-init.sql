-- Runs once on a new PostgreSQL volume.
-- Passwords are supplied by the container entrypoint only for the owner; the
-- runtime role is created here from the app password environment is not
-- available inside .sql. Use the provided shell command in DEPLOYMENT.md to
-- rotate/set the runtime password, or adapt with a psql variable.
--
-- This file intentionally contains no credentials.
DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'teapcare_app') THEN
    CREATE ROLE teapcare_app LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
  END IF;
END $$;
GRANT CONNECT ON DATABASE teapcare TO teapcare_app;
GRANT USAGE ON SCHEMA public TO teapcare_app;
