#!/bin/sh
# Applies init.sql. Runs twice in Compose: on the first start of an empty volume (image entrypoint),
# and from `db-init` on every `--profile apps up`, so existing volumes pick up changes too.
set -eu

psql -v ON_ERROR_STOP=1 -q --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" \
  -v migration_password="$MIGRATION_DB_PASSWORD" \
  -v api_password="$API_DB_PASSWORD" \
  -v notification_password="$NOTIFICATION_DB_PASSWORD" \
  -f /init/init.sql

# Integration tests clone their databases from this one.
if [ -n "${POSTGRES_TEST_DB:-}" ]; then
  psql -v ON_ERROR_STOP=1 -q --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" \
    -v test_db="$POSTGRES_TEST_DB" <<'SQL'
SELECT format('CREATE DATABASE %I', :'test_db')
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = :'test_db')
\gexec
SQL
fi
