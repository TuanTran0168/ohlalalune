#!/bin/sh
# Gives the wallet a database and an account of its own. Running it again
# changes nothing.
set -eu

psql --set ON_ERROR_STOP=1 --quiet \
  --set wallet_user="$WALLET_USER" \
  --set wallet_password="$WALLET_PASSWORD" \
  --set wallet_database="$WALLET_DATABASE" \
  --set main_database="$PGDATABASE" <<'SQL'
SELECT format('CREATE ROLE %I LOGIN PASSWORD %L', :'wallet_user', :'wallet_password')
WHERE NOT EXISTS (SELECT FROM pg_roles WHERE rolname = :'wallet_user') \gexec
SELECT format('CREATE DATABASE %I OWNER %I', :'wallet_database', :'wallet_user')
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = :'wallet_database') \gexec
REVOKE CONNECT ON DATABASE :"wallet_database" FROM PUBLIC;
REVOKE CONNECT ON DATABASE :"main_database" FROM PUBLIC;
SQL
