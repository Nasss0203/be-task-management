#!/usr/bin/env bash
set -Eeuo pipefail
umask 077

STAGING_HOME="${STAGING_HOME:-/opt/taskmanly-staging}"
PARAMETER_PATH="/taskmanly/staging"
METRIC_NAMESPACE="Taskmanly/Staging"
POSTGRES_IMAGE="postgres:18-alpine"
LOCK_WAIT_SECONDS="${LOCK_WAIT_SECONDS:-600}"
START_TIMEOUT_SECONDS="${START_TIMEOUT_SECONDS:-180}"
MIN_FREE_KB="${MIN_FREE_KB:-6291456}"
MEMINFO_FILE="${MEMINFO_FILE:-/proc/meminfo}"
export COMPOSE_PROJECT_NAME="${COMPOSE_PROJECT_NAME:-taskmanly-staging}"

work=""
restart_release=""
restore_container=""
extract_container=""
new_release=""

log() {
  printf '%s %s\n' "$(date -u +%FT%TZ)" "$*"
}

die() {
  printf '%s ERROR: %s\n' "$(date -u +%FT%TZ)" "$*" >&2
  exit 1
}

cleanup() {
  local status=$?
  trap - EXIT INT TERM
  set +e
  if [[ -n "$restart_release" ]]; then
    log "Starting the current app again"
    if start_release "$restart_release"; then
      log "The current app is healthy again"
    else
      echo "ERROR: the current app could not be started again" >&2
      new_release=""
      status=1
    fi
  fi
  [[ -z "$restore_container" ]] || docker rm --force --volumes "$restore_container" > /dev/null
  [[ -z "$extract_container" ]] || docker rm "$extract_container" > /dev/null
  [[ -z "$new_release" ]] || rm -rf -- "$new_release"
  [[ -z "$work" ]] || rm -rf -- "$work"
  exit "$status"
}

acquire_lock() {
  exec 9> "$STAGING_HOME/deploy.lock"
  flock -w "$LOCK_WAIT_SECONDS" 9 || die "Another deploy or backup is still running"
}

require_sha() {
  [[ "$1" =~ ^[0-9a-f]{40}$ ]] || die "The commit must be a full 40-character SHA"
}

current_release() {
  if [[ -L "$STAGING_HOME/current" ]]; then
    readlink -f "$STAGING_HOME/current"
  fi
}

release_sha() {
  cat "$1/sha"
}

read_setting() {
  local line
  while IFS= read -r line || [[ -n "$line" ]]; do
    if [[ "${line%%=*}" == "$2" ]]; then
      printf '%s' "${line#*=}"
      return 0
    fi
  done < "$1/app.env"
  return 1
}

compose() {
  local release="$1" release_commit
  shift
  release_commit="$(release_sha "$release")"
  IMAGE_URI="$ECR_REPOSITORY_URI:$release_commit" \
    TOOLS_IMAGE_URI="$ECR_REPOSITORY_URI:tools-$release_commit" \
    API_DOMAIN="$(read_setting "$release" API_DOMAIN)" \
    DB_USER="$(read_setting "$release" DB_USER)" \
    DB_PASSWORD="$(read_setting "$release" DB_PASSWORD)" \
    DB_NAME="$(read_setting "$release" DB_NAME)" \
    AWS_REGION="$AWS_REGION" \
    LOG_GROUP="$LOG_GROUP" \
    docker compose \
    --env-file /dev/null \
    --project-directory "$release" \
    -f "$release/docker-compose.prod.yml" \
    -f "$release/docker-compose.staging.yml" \
    "$@"
}

start_release() {
  compose "$1" up --detach --wait --wait-timeout "$START_TIMEOUT_SECONDS" < /dev/null
}

fetch_parameters() {
  aws ssm get-parameters-by-path \
    --region "$AWS_REGION" \
    --path "$1" \
    --with-decryption \
    --output json > "$work/parameters.json" || die "Could not read $1 from Parameter Store"
  python3 -I - "$work/parameters.json" "$1" "$2" "$3" << 'PYTHON'
import json
import re
import sys

source, prefix, required_file, output = sys.argv[1:]
with open(source, encoding="utf-8") as file:
    response = json.load(file)
if response.get("NextToken"):
    sys.exit("ERROR: the list of parameters is incomplete")

reserved = {
    "COMPOSE_FILE",
    "COMPOSE_PROJECT_NAME",
    "IMAGE_URI",
    "TOOLS_IMAGE_URI",
    "MIGRATION_ALLOW_DESTRUCTIVE",
    "NODE_ENV",
    "NODE_OPTIONS",
    "PATH",
}
settings = {}
for parameter in response["Parameters"]:
    name = parameter["Name"][len(prefix) + 1 :]
    value = parameter["Value"]
    if not re.fullmatch(r"[A-Z][A-Z0-9_]*", name) or name in reserved:
        sys.exit(f"ERROR: parameter name {name!r} is not allowed")
    if any(character in value for character in "\r\n\0"):
        sys.exit(f"ERROR: {name} must be a single line")
    settings[name] = value

with open(required_file, encoding="utf-8") as file:
    required = file.read().split()
missing = [name for name in required if not settings.get(name, "").strip()]
if missing:
    sys.exit("ERROR: missing parameters: " + ", ".join(missing))

with open(output, "w", encoding="utf-8", newline="\n") as file:
    for name, value in sorted(settings.items()):
        file.write(f"{name}={value}\n")
PYTHON
  rm -f -- "$work/parameters.json"
}

check_disk() {
  local available
  available="$(df --output=avail -k "$STAGING_HOME" | tail -n 1 | tr -d ' ')"
  [[ "$available" =~ ^[0-9]+$ ]] || die "Could not check free disk space"
  ((available >= MIN_FREE_KB)) || die "Not enough free disk space"
}

prepare_release() {
  local commit="$1" image file
  check_disk
  mkdir -p "$STAGING_HOME/releases" "$work/docker"
  new_release="$(mktemp -d "$STAGING_HOME/releases/$commit-$(date -u +%Y%m%dT%H%M%SZ)-XXXXXX")"
  aws ecr get-login-password --region "$AWS_REGION" |
    docker --config "$work/docker" login --username AWS --password-stdin "${ECR_REPOSITORY_URI%%/*}" > /dev/null
  for image in "$ECR_REPOSITORY_URI:$commit" "$ECR_REPOSITORY_URI:tools-$commit"; do
    log "Pulling $image"
    docker --config "$work/docker" pull --quiet "$image" > /dev/null
  done

  extract_container="$(docker create "$ECR_REPOSITORY_URI:tools-$commit")"
  for file in docker-compose.prod.yml Caddyfile; do
    docker cp "$extract_container:/app/$file" "$new_release/$file" > /dev/null
  done
  for file in docker-compose.staging.yml staging.sh required-env.txt required-init-env.txt; do
    docker cp "$extract_container:/app/deploy/staging/$file" "$new_release/$file" > /dev/null
  done
  docker rm "$extract_container" > /dev/null
  extract_container=""

  printf '%s\n' "$commit" > "$new_release/sha"
  fetch_parameters "$PARAMETER_PATH" "$new_release/required-env.txt" "$new_release/app.env"
  compose "$new_release" --profile tools config --quiet
}

check_database_settings() {
  local name
  for name in DB_USER DB_PASSWORD DB_NAME; do
    [[ "$(read_setting "$1" "$name")" == "$(read_setting "$2" "$name")" ]] ||
      die "$name changed in Parameter Store. Change it in PostgreSQL by hand first"
  done
}

pending_migrations() {
  local output count
  output="$(compose "$1" run --rm --no-deps -T tools \
    node -r ts-node/register -r tsconfig-paths/register scripts/pending-migrations.ts < /dev/null)" ||
    return 1
  count="$(sed -n 's/^PENDING_MIGRATIONS=\([0-9][0-9]*\)$/\1/p' <<< "$output")"
  [[ "$count" =~ ^[0-9]+$ ]] || return 1
  printf '%s' "$count"
}

backup_database() {
  local release="$1" commit file size uploaded
  commit="$(release_sha "$release")"
  backup_key="database/$(date -u +%Y%m%dT%H%M%SZ)-$commit.dump"
  file="$work/database.dump"
  log "Backing up the database"
  compose "$release" exec -T postgres \
    sh -c 'exec pg_dump -Fc -U "$POSTGRES_USER" -d "$POSTGRES_DB"' < /dev/null > "$file" || return 1
  compose "$release" exec -T postgres pg_restore --list < "$file" > /dev/null || return 1
  size="$(stat -c %s "$file")" || return 1
  aws s3 cp "$file" "s3://$BACKUP_BUCKET/$backup_key" \
    --region "$AWS_REGION" --only-show-errors || return 1
  uploaded="$(aws s3api head-object --region "$AWS_REGION" --bucket "$BACKUP_BUCKET" \
    --key "$backup_key" --query ContentLength --output text)" || return 1
  [[ "$uploaded" == "$size" ]] || return 1
  rm -f -- "$file"
  log "Backup saved as $backup_key"
}

activate() {
  local release="$1" current="$2"
  if [[ -n "$current" ]]; then
    ln -sfn "$current" "$STAGING_HOME/previous.new"
    mv -Tf "$STAGING_HOME/previous.new" "$STAGING_HOME/previous"
  fi
  ln -sfn "$release" "$STAGING_HOME/current.new"
  mv -Tf "$STAGING_HOME/current.new" "$STAGING_HOME/current"
  rm -f -- "$STAGING_HOME/migration-started" "$STAGING_HOME/migration-reviewed"
  new_release=""
}

prune_old_releases() {
  local current previous release keep tag
  current="$(current_release)"
  previous="$(readlink -f "$STAGING_HOME/previous" || true)"
  keep=" $(release_sha "$current") "
  if [[ -n "$previous" && -f "$previous/sha" ]]; then
    keep+="$(release_sha "$previous") "
  fi
  for release in "$STAGING_HOME"/releases/*; do
    if [[ "$release" != "$current" && "$release" != "$previous" ]]; then
      rm -rf -- "$release"
    fi
  done
  while read -r tag; do
    if [[ "${tag#tools-}" =~ ^[0-9a-f]{40}$ && "$keep" != *" ${tag#tools-} "* ]]; then
      docker image rm "$ECR_REPOSITORY_URI:$tag" > /dev/null || log "Could not remove old image $tag"
    fi
  done < <(docker image ls --format '{{.Tag}}' "$ECR_REPOSITORY_URI")
}

deploy() {
  local commit="$1" current release pending can_roll_back=1
  require_sha "$commit"
  acquire_lock
  [[ -f "$STAGING_HOME/initialized" ]] || die "The database has not been set up. Run init by hand first"
  [[ ! -f "$STAGING_HOME/migration-started" ]] ||
    die "An earlier migration needs a manual check. See the staging guide before running allow-retry"
  current="$(current_release)"
  if [[ -z "$current" || -f "$STAGING_HOME/migration-reviewed" ]]; then
    can_roll_back=0
  fi

  prepare_release "$commit"
  if [[ -n "$current" ]]; then
    check_database_settings "$current" "$new_release"
  fi
  pending="$(pending_migrations "$new_release")" || die "Could not check for pending migrations"
  log "Pending migrations: $pending"

  if ((pending > 0)); then
    if [[ -n "$current" ]]; then
      if ((can_roll_back)); then
        restart_release="$current"
      fi
      compose "$current" stop app < /dev/null
    fi
    backup_database "${current:-$new_release}" || die "Backup failed. No migration was run"
    printf '%s\n' "$commit" > "$STAGING_HOME/migration-started"
    restart_release=""
    can_roll_back=0
    log "Running migrations"
    compose "$new_release" run --rm --no-deps -T tools npm run migration:run < /dev/null ||
      die "Migration failed. The app stays stopped and the database was not restored"
  else
    backup_database "${current:-$new_release}" || die "Backup failed. The app was not changed"
  fi

  release="$new_release"
  if ((can_roll_back)); then
    restart_release="$current"
  else
    new_release=""
  fi
  log "Starting $commit"
  if ! start_release "$release"; then
    if ((can_roll_back)); then
      die "The new app is not healthy. Rolling back"
    fi
    die "The new app is not healthy and cannot be rolled back automatically. Its files are in $release"
  fi
  restart_release=""
  activate "$release" "$current"
  log "Deployed $commit"
  prune_old_releases
}

init() {
  local commit="$1" release volume
  require_sha "$commit"
  acquire_lock
  [[ ! -e "$STAGING_HOME/initialized" && ! -L "$STAGING_HOME/current" ]] || die "Staging is already set up"
  volume="${COMPOSE_PROJECT_NAME}_postgres18_data"
  [[ -z "$(docker volume ls --quiet --filter "name=^${volume}$")" ]] ||
    die "Volume $volume already exists. Check it by hand; do not delete it"

  prepare_release "$commit"
  fetch_parameters "$PARAMETER_PATH/init" "$new_release/required-init-env.txt" "$work/init.env"
  local -a secrets=()
  local line
  while IFS= read -r line; do
    [[ "$line" == SUPER_ADMIN_* ]] || die "Only SUPER_ADMIN_* parameters are allowed in $PARAMETER_PATH/init"
    export "${line?}"
    secrets+=(-e "${line%%=*}")
  done < "$work/init.env"

  compose "$new_release" up --detach --wait --wait-timeout "$START_TIMEOUT_SECONDS" postgres redis < /dev/null
  compose "$new_release" run --rm --no-deps -T \
    -e BASELINE_BOOTSTRAP_CONFIRM=EMPTY_DATABASE "${secrets[@]}" \
    tools npm run db:init -- \
    --expect-host=postgres --expect-port=5432 \
    --expect-database="$(read_setting "$new_release" DB_NAME)" --apply < /dev/null ||
    die "Database setup failed. Check the database; do not run init again or delete the volume"
  touch "$STAGING_HOME/initialized"
  release="$new_release"
  new_release=""
  start_release "$release" || die "The database is ready, but the app is not healthy. Its files are in $release"
  activate "$release" ""
  log "Staging is running $commit"
}

database_summary() {
  "$@" sh -c 'psql -X -v ON_ERROR_STOP=1 -At -U "$POSTGRES_USER" -d "$POSTGRES_DB"' << 'SQL'
SELECT format('SELECT %L, count(*) FROM %I.%I', schemaname || '.' || tablename, schemaname, tablename)
FROM pg_tables
WHERE schemaname NOT IN ('pg_catalog', 'information_schema')
ORDER BY 1 \gexec
SQL
}

database_schema() {
  "$@" sh -c 'pg_dump --schema-only --no-owner --no-privileges -U "$POSTGRES_USER" -d "$POSTGRES_DB"' < /dev/null |
    grep -vE '^\\(un)?restrict '
}

restore_check() {
  local current ready=0
  acquire_lock
  current="$(current_release)"
  [[ -n "$current" ]] || die "Staging has not been set up"
  [[ ! -f "$STAGING_HOME/migration-started" ]] || die "An earlier migration needs a manual check"

  restart_release="$current"
  compose "$current" stop app < /dev/null
  database_summary compose "$current" exec -T postgres > "$work/source.counts"
  database_schema compose "$current" exec -T postgres > "$work/source.sql"
  [[ -s "$work/source.counts" && -s "$work/source.sql" ]] || die "Could not read the staging database"
  backup_database "$current" || die "Backup failed"
  aws s3 cp "s3://$BACKUP_BUCKET/$backup_key" "$work/restore.dump" \
    --region "$AWS_REGION" --only-show-errors || die "Could not download the backup"

  restore_container="$(docker run --detach --network none \
    -e POSTGRES_USER="$(read_setting "$current" DB_USER)" \
    -e POSTGRES_DB="$(read_setting "$current" DB_NAME)" \
    -e POSTGRES_HOST_AUTH_METHOD=trust "$POSTGRES_IMAGE")"
  for _ in {1..60}; do
    if docker exec "$restore_container" sh -c \
      'pg_isready -q -h 127.0.0.1 -U "$POSTGRES_USER" -d "$POSTGRES_DB"'; then
      ready=1
      break
    fi
    sleep 1
  done
  ((ready)) || die "The temporary PostgreSQL did not start"
  docker exec -i "$restore_container" sh -c \
    'pg_restore --exit-on-error --no-owner --no-privileges -U "$POSTGRES_USER" -d "$POSTGRES_DB"' \
    < "$work/restore.dump" || die "The backup could not be restored"
  database_summary docker exec -i "$restore_container" > "$work/restored.counts"
  database_schema docker exec -i "$restore_container" > "$work/restored.sql"
  docker exec -i "$restore_container" sh -c \
    'createdb -U "$POSTGRES_USER" source_schema && psql -X -q -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d source_schema' \
    < "$work/source.sql" > /dev/null || die "The staging schema could not be copied for comparison"
  database_schema docker exec -i -e POSTGRES_DB=source_schema "$restore_container" > "$work/expected.sql"
  cmp -s "$work/source.counts" "$work/restored.counts" || die "Row counts do not match"
  cmp -s "$work/expected.sql" "$work/restored.sql" || die "The schema does not match"
  log "Restore check passed: $(wc -l < "$work/source.counts") tables from $backup_key"
}

put_metric() {
  aws cloudwatch put-metric-data --region "$AWS_REGION" \
    --namespace "$METRIC_NAMESPACE" --metric-name "$1" --value "$2"
}

disk_used_percent() {
  df --output=pcent "$STAGING_HOME" | tail -n 1 | tr -d ' %'
}

memory_used_percent() {
  awk '
    $1 == "MemTotal:" { total = $2 }
    $1 == "MemAvailable:" { available = $2; found = 1 }
    END {
      if (!total || !found) exit 1
      printf "%d", (total - available) * 100 / total
    }
  ' "$MEMINFO_FILE"
}

put_usage_metric() {
  local value
  if ! value="$("$2")" || [[ ! "$value" =~ ^[0-9]+$ ]] || ! put_metric "$1" "$value"; then
    log "Could not report $1"
  fi
}

backup() {
  local current status=0
  acquire_lock
  current="$(current_release)"
  [[ -n "$current" ]] || status=1
  if ((status == 0)); then
    backup_database "$current" || status=1
  fi
  put_metric BackupSucceeded "$((1 - status))"
  ((status == 0)) || die "The scheduled backup failed"
}

health() {
  local current domain value=0
  current="$(current_release)"
  if [[ -n "$current" ]] && domain="$(read_setting "$current" API_DOMAIN)" &&
    curl --fail --silent --output /dev/null --max-time 10 "https://$domain/api/v1/health"; then
    value=1
  fi
  put_metric ApiHealthy "$value"
  put_usage_metric DiskUsedPercent disk_used_percent
  put_usage_metric MemoryUsedPercent memory_used_percent
}

allow_retry() {
  acquire_lock
  [[ -f "$STAGING_HOME/migration-started" ]] || die "No migration is waiting for a manual check"
  mv -- "$STAGING_HOME/migration-started" "$STAGING_HOME/migration-reviewed"
  log "The next deploy may continue, but it will not roll back automatically"
}

main() {
  local action="${1:-}"
  shift || true
  source "$STAGING_HOME/host.env"
  : "${AWS_REGION:?}" "${ECR_REPOSITORY_URI:?}" "${BACKUP_BUCKET:?}" "${LOG_GROUP:?}"
  work="$(mktemp -d)"
  trap cleanup EXIT
  trap 'exit 130' INT
  trap 'exit 143' TERM

  case "$action" in
    init) init "${1:-}" ;;
    deploy) deploy "${1:-}" ;;
    backup) backup ;;
    restore-check) restore_check ;;
    health) health ;;
    allow-retry) allow_retry ;;
    *) die "Usage: staging.sh init|deploy <commit-sha> or backup|restore-check|health|allow-retry" ;;
  esac
}

main "$@"
