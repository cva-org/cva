#!/bin/sh
# Runs once, when the image starts on an empty volume.
set -eu

run() {
  psql -v ON_ERROR_STOP=1 -q --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" "$@"
}

run -f /init/init.sql

run \
  -v migration="$MIGRATION_DB_PASSWORD" \
  -v api="$API_DB_PASSWORD" \
  -v payment="$PAYMENT_DB_PASSWORD" \
  -v notification="$NOTIFICATION_DB_PASSWORD" <<'SQL'
ALTER ROLE migration PASSWORD :'migration';
ALTER ROLE api PASSWORD :'api';
ALTER ROLE payment PASSWORD :'payment';
ALTER ROLE notification PASSWORD :'notification';
SQL
