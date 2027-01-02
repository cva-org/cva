-- Roles, schemas and grants; safe to run again. Passwords are set in init.sh.
-- Plain SQL without psql commands, because the integration tests run it too.

DO $$
DECLARE
  service text;
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'migration') THEN
    CREATE ROLE migration LOGIN;
  END IF;
  ALTER ROLE migration SET statement_timeout = '5min';
  -- A migration that waits for a lock blocks every later query on that table.
  ALTER ROLE migration SET lock_timeout = '10s';

  -- Lets an admin that is not a superuser (managed Postgres) act for `migration` below.
  IF NOT pg_has_role(current_user, 'migration', 'USAGE') THEN
    EXECUTE format('GRANT migration TO %I', current_user);
  END IF;

  EXECUTE format('REVOKE ALL ON DATABASE %I FROM PUBLIC', current_database());
  -- CREATE: the migration tool keeps its own records in the schema `prisma`.
  EXECUTE format('GRANT CONNECT, CREATE, TEMPORARY ON DATABASE %I TO migration', current_database());

  FOREACH service IN ARRAY ARRAY['api', 'payment', 'notification'] LOOP
    IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = service) THEN
      EXECUTE format('CREATE ROLE %I LOGIN', service);
    END IF;
    -- For connections that do not use createPool().
    EXECUTE format('ALTER ROLE %1$I SET search_path = %1$I', service);
    EXECUTE format('ALTER ROLE %I SET statement_timeout = %L', service, '5s');
    EXECUTE format('GRANT CONNECT ON DATABASE %I TO %I', current_database(), service);
    EXECUTE format('CREATE SCHEMA IF NOT EXISTS %I AUTHORIZATION migration', service);
    EXECUTE format('GRANT USAGE ON SCHEMA %1$I TO %1$I', service);
    -- Default privileges cover the tables that `migration` creates later.
    EXECUTE format(
      'ALTER DEFAULT PRIVILEGES FOR ROLE migration IN SCHEMA %1$I
         GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO %1$I', service);
    EXECUTE format(
      'ALTER DEFAULT PRIVILEGES FOR ROLE migration IN SCHEMA %1$I
         GRANT USAGE, SELECT ON SEQUENCES TO %1$I', service);
  END LOOP;
END
$$;
