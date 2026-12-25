-- Roles, schemas and extensions. Safe to run again: existing roles only get their settings updated.
-- `migration` owns every table. `api` and `notification` read and write rows in their own schema only.
--
-- psql -v ON_ERROR_STOP=1 -v migration_password=… -v api_password=… -v notification_password=… -f init.sql

SELECT format('CREATE ROLE %I LOGIN', name)
FROM (VALUES ('migration'), ('api'), ('notification')) AS roles(name)
WHERE NOT EXISTS (SELECT FROM pg_roles WHERE rolname = name)
\gexec

ALTER ROLE migration WITH LOGIN PASSWORD :'migration_password';
ALTER ROLE api WITH LOGIN PASSWORD :'api_password';
ALTER ROLE notification WITH LOGIN PASSWORD :'notification_password';

-- Raw SQL uses current_schema(), so the path is fixed on the role instead of in each connection.
ALTER ROLE api SET search_path = api, extensions;
ALTER ROLE notification SET search_path = notification, extensions;
-- Without `api` here: Postgres prints CHECK functions unqualified when their schema is on the path,
-- and the schema check after a migration then reports a mismatch.
ALTER ROLE migration SET search_path = public;

ALTER ROLE api SET statement_timeout = '5s';
ALTER ROLE notification SET statement_timeout = '5s';
ALTER ROLE migration SET statement_timeout = '5min';
ALTER ROLE migration SET lock_timeout = '10s';

SELECT format('REVOKE ALL ON DATABASE %I FROM PUBLIC', current_database())
\gexec
SELECT format('GRANT CONNECT ON DATABASE %I TO migration, api, notification', current_database())
\gexec
-- The migration tool also creates its own bookkeeping schema, `prisma`.
SELECT format('GRANT CREATE, TEMPORARY ON DATABASE %I TO migration', current_database())
\gexec

-- Membership lets a non-superuser admin (managed Postgres) create schemas and defaults for `migration`.
SELECT format('GRANT migration TO %I', current_user)
WHERE NOT pg_has_role(current_user, 'migration', 'USAGE')
\gexec

CREATE SCHEMA IF NOT EXISTS extensions;
CREATE EXTENSION IF NOT EXISTS btree_gist WITH SCHEMA extensions;
CREATE EXTENSION IF NOT EXISTS pg_trgm WITH SCHEMA extensions;
GRANT USAGE ON SCHEMA extensions TO migration, api, notification;

CREATE SCHEMA IF NOT EXISTS api AUTHORIZATION migration;
CREATE SCHEMA IF NOT EXISTS notification AUTHORIZATION migration;
GRANT USAGE ON SCHEMA api TO api;
GRANT USAGE ON SCHEMA notification TO notification;

-- Default privileges cover tables created later; the plain grants cover tables that already exist.
ALTER DEFAULT PRIVILEGES FOR ROLE migration IN SCHEMA api
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO api;
ALTER DEFAULT PRIVILEGES FOR ROLE migration IN SCHEMA api GRANT USAGE, SELECT ON SEQUENCES TO api;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA api TO api;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA api TO api;

ALTER DEFAULT PRIVILEGES FOR ROLE migration IN SCHEMA notification
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO notification;
ALTER DEFAULT PRIVILEGES FOR ROLE migration IN SCHEMA notification
  GRANT USAGE, SELECT ON SEQUENCES TO notification;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA notification TO notification;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA notification TO notification;
