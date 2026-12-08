#!/usr/bin/env bash
# walkin-pgdump — B5 docker-exec pg_dump wrapper for the CloudonFire VPS.
#
# The VPS host has NO postgres client binary, but each Postgres runs in a
# docker container (deploy-postgres-1 / deploy-postgres-staging-1, image
# postgres:16-alpine) that DOES ship pg_dump. The BackupScheduler invokes a
# command with exactly:
#   -h <host> -p <hostport> -U <user> --dbname=<db> --format=plain --no-owner
# and PGPASSWORD in env (from DATABASE_URL). This wrapper parses those args,
# maps the HOST port to the owning container, and streams a plain-SQL dump to
# stdout from INSIDE the container (where pg_dump + the DB socket live).
#
# Both prod and staging APIs point PG_DUMP_PATH at this single script, so a
# host port is the discriminator: 5432 -> prod, 5433 -> staging.
#
# Installed on the VPS at /usr/local/bin/walkin-pgdump (chmod +x).

set -euo pipefail

host=""
port=""
user=""
dbname=""
while [[ $# -gt 0 ]]; do
  case "$1" in
    -h)            host="$2"; shift 2 ;;
    -p)            port="$2"; shift 2 ;;
    -U)            user="$2"; shift 2 ;;
    --dbname=*)    dbname="${1#--dbname=}"; shift ;;
    --dbname)      dbname="$2"; shift 2 ;;
    # passthrough-only flags the scheduler sends; not needed inside the container
    --format=*)    shift ;;
    --no-owner)    shift ;;
    *)             shift ;;
  esac
done

if [[ -z "$dbname" || -z "$port" ]]; then
  echo "walkin-pgdump: could not parse -p / --dbname from: $*" >&2
  exit 2
fi

# Host port -> the postgres container that owns it (container-internal is 5432).
case "$port" in
  5433) container="deploy-postgres-staging-1";;
  5432) container="deploy-postgres-1";;
  *)
    echo "walkin-pgdump: unknown host port '$port' (expect 5432 or 5433)" >&2
    exit 3
    ;;
esac

internal_port=5432
dbuser="${user:-walkin}"
# DB password is taken from the caller's environment (from DATABASE_URL);
# the VPS host stores no credentials.
pgpass="${PGPASSWORD:-}"

exec docker exec -e PGPASSWORD="$pgpass" "$container" pg_dump \
  -h 127.0.0.1 -p "$internal_port" -U "$dbuser" \
  --dbname="$dbname" --format=plain --no-owner
