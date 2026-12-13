#!/usr/bin/env bash
set -uo pipefail

FAKE_REPO="$(cd "$(dirname "$0")/../../.." && pwd)"
SCRIPTS="$FAKE_REPO/deploy/staging"
root="$(mktemp -d)"
trap 'rm -rf -- "$root"' EXIT

mkdir "$root/bin"
for name in docker aws git curl df; do
  cp "$SCRIPTS/tests/fake-command.sh" "$root/bin/$name"
  chmod +x "$root/bin/$name"
done
PATH="$root/bin:$PATH"
export PATH FAKE_REPO FAKE STAGING_HOME MEMINFO_FILE
export MIN_FREE_KB=1 LOCK_WAIT_SECONDS=1 START_TIMEOUT_SECONDS=1

OLD="$(printf 'a%.0s' {1..40})"
NEW="$(printf 'b%.0s' {1..40})"
NEXT="$(printf 'c%.0s' {1..40})"
SECRET="p'a\"s\$HOME #x\\=="
failures=0
passed=0
case_number=0
status=0

write_parameters() {
  python3 -I - "$SCRIPTS/required-env.txt" "$FAKE/parameters.json" "$SECRET" "$@" << 'PYTHON'
import json
import sys

required, output, secret, *changes = sys.argv[1:]
with open(required, encoding="utf-8") as file:
    settings = {name: "value" for name in file.read().split()}
settings.update(API_DOMAIN="api.example.test", DB_PASSWORD=secret)
for change in changes:
    name, value = change.split("=", 1)
    if value == "REMOVE":
        settings.pop(name)
    else:
        settings[name] = value.replace("NEWLINE", "\n")
with open(output, "w", encoding="utf-8") as file:
    json.dump(
        {
            "Parameters": [
                {"Name": f"/taskmanly/staging/{name}", "Value": value}
                for name, value in settings.items()
            ]
        },
        file,
    )
PYTHON
}

new_case() {
  case_number=$((case_number + 1))
  title="$1"
  FAKE="$root/case-$case_number/fake"
  STAGING_HOME="$root/case-$case_number/home"
  mkdir -p "$FAKE" "$STAGING_HOME/releases"
  : > "$FAKE/calls"
  echo "PENDING_MIGRATIONS=0" > "$FAKE/pending"
  printf '%s\n' \
    'AWS_REGION=ap-southeast-1' \
    'ECR_REPOSITORY_URI=registry.example.test/back-task' \
    'BACKUP_BUCKET=backups' \
    'LOG_GROUP=/taskmanly/staging' > "$STAGING_HOME/host.env"
  write_parameters
}

with_current() {
  local release="$STAGING_HOME/releases/$OLD-old"
  mkdir "$release"
  echo "$OLD" > "$release/sha"
  printf 'API_DOMAIN=api.example.test\nDB_USER=value\nDB_PASSWORD=%s\nDB_NAME=value\n' \
    "$SECRET" > "$release/app.env"
  ln -s "$release" "$STAGING_HOME/current"
  touch "$STAGING_HOME/initialized"
}

run() {
  status=0
  timeout 30 bash "$SCRIPTS/staging.sh" "$@" > "$FAKE/output" 2>&1 || status=$?
}

check() {
  if "${@:2}"; then
    passed=$((passed + 1))
  else
    failures=$((failures + 1))
    echo "FAILED: $title: $1"
    sed 's/^/  /' "$FAKE/output" 2> /dev/null
    echo "  calls: $(tr '\n' ';' < "$FAKE/calls")"
  fi
}

succeeded() { ((status == 0)); }
failed() { ((status != 0 && status != 99 && status != 124)); }
calls_are() { [[ "$(grep -v '^pull$' "$FAKE/calls" | paste -sd, -)" == "$1" ]]; }
not_called() { ! grep -q "$1" "$FAKE/calls"; }
current_is() { [[ "$(cat "$STAGING_HOME/current/sha")" == "$1" ]]; }
missing() { [[ ! -e "$1" ]]; }
says() { grep -qF "$1" "$FAKE/output"; }
no_secret() { ! grep -qF "$SECRET" "$FAKE/output"; }
release_count() { [[ "$(find "$STAGING_HOME/releases" -mindepth 1 -maxdepth 1 | wc -l)" == "$1" ]]; }

new_case "deploy without migrations"
with_current
run deploy "$NEW"
check "succeeds" succeeded
check "backs up before starting" calls_are "check-pending b,dump,upload,start b"
check "records the new release" current_is "$NEW"
check "keeps the previous release" test "$(cat "$STAGING_HOME/previous/sha")" = "$OLD"
check "keeps the secret unchanged for Compose" test "$(cat "$FAKE/seen-db-password")" = "$SECRET"
check "keeps the secret unchanged in the app settings" grep -qxF "DB_PASSWORD=$SECRET" "$STAGING_HOME/current/app.env"
check "lets only the owner read the settings" test "$(stat -c %a "$(readlink -f "$STAGING_HOME/current")/app.env")" = 600
check "does not print secrets" no_secret

new_case "removes only old project images and releases"
with_current
mkdir "$STAGING_HOME/releases/oldest"
echo "$NEXT" > "$STAGING_HOME/releases/oldest/sha"
printf '%s\n' "$OLD" "tools-$OLD" "$NEW" "tools-$NEW" "$NEXT" "tools-$NEXT" latest > "$FAKE/images"
run deploy "$NEW"
check "removes only the old images" test \
  "$(grep remove-image "$FAKE/calls" | paste -sd, -)" = "remove-image $NEXT,remove-image tools-$NEXT"
check "keeps two releases" release_count 2

new_case "deploy with migrations"
with_current
echo "PENDING_MIGRATIONS=2" > "$FAKE/pending"
run deploy "$NEW"
check "succeeds" succeeded
check "stops, backs up, migrates once, then starts" calls_are "check-pending b,stop,dump,upload,migrate b,start b"
check "clears the migration marker" missing "$STAGING_HOME/migration-started"

for step in dump dump-list upload upload-size; do
  new_case "$step failure before a migration"
  with_current
  echo "PENDING_MIGRATIONS=1" > "$FAKE/pending"
  touch "$FAKE/fail-$step"
  run deploy "$NEW"
  check "fails" failed
  check "does not migrate" not_called "migrate"
  check "starts the old app again" test "$(tail -n 1 "$FAKE/calls")" = "start a"
  check "keeps the current release" current_is "$OLD"
done

new_case "backup failure without migrations"
with_current
touch "$FAKE/fail-upload"
run deploy "$NEW"
check "fails" failed
check "does not touch the app" calls_are "check-pending b,dump,upload"

new_case "migration failure"
with_current
echo "PENDING_MIGRATIONS=1" > "$FAKE/pending"
touch "$FAKE/fail-migrate"
run deploy "$NEW"
check "fails" failed
check "leaves the app stopped" calls_are "check-pending b,stop,dump,upload,migrate b"
check "keeps the migration marker" test -f "$STAGING_HOME/migration-started"
: > "$FAKE/calls"
run deploy "$NEXT"
check "blocks the next deploy" failed
check "does nothing in the blocked deploy" calls_are ""
run allow-retry
check "allows a retry after a manual check" succeeded
rm "$FAKE/fail-migrate"
echo "PENDING_MIGRATIONS=0" > "$FAKE/pending"
touch "$FAKE/unhealthy-c"
: > "$FAKE/calls"
run deploy "$NEXT"
check "does not roll back to the old schema's app" calls_are "check-pending c,dump,upload,start c"
rm "$FAKE/unhealthy-c"
run deploy "$NEXT"
check "can then move forward" current_is "$NEXT"
check "clears the reviewed marker" missing "$STAGING_HOME/migration-reviewed"

new_case "unhealthy app without migrations"
with_current
touch "$FAKE/unhealthy-b"
run deploy "$NEW"
check "still fails" failed
check "rolls back" calls_are "check-pending b,dump,upload,start b,start a"
check "keeps the old release" current_is "$OLD"
check "removes the failed release" release_count 1

new_case "rollback failure"
with_current
touch "$FAKE/unhealthy-a" "$FAKE/unhealthy-b"
run deploy "$NEW"
check "fails" failed
check "reports it" says "the current app could not be started again"
check "keeps the new release files" release_count 2

new_case "unhealthy app after a migration"
with_current
echo "PENDING_MIGRATIONS=1" > "$FAKE/pending"
touch "$FAKE/unhealthy-b"
run deploy "$NEW"
check "fails" failed
check "does not roll back" calls_are "check-pending b,stop,dump,upload,migrate b,start b"
check "keeps the migration marker" test -f "$STAGING_HOME/migration-started"
check "keeps the new release files" release_count 2

for step in pull parameters config pending; do
  new_case "$step failure"
  with_current
  touch "$FAKE/fail-$step"
  run deploy "$NEW"
  check "fails" failed
  check "does not touch the app" not_called "stop\|start\|migrate\|dump"
  check "removes the failed release" release_count 1
  check "does not print secrets" no_secret
done

new_case "unreadable migration result"
with_current
echo "something else" > "$FAKE/pending"
run deploy "$NEW"
check "fails" failed
check "does not touch the app" not_called "stop\|start\|migrate\|dump"

for change in \
  "JWT_ACCESS_TOKEN_SECRET=REMOVE" \
  "TEMPLATE_RENDER_INTERNAL_KEY=REMOVE" \
  "JWT_ACCESS_TOKEN_SECRET= " \
  "EXTRA=firstNEWLINEsecond" \
  "lower=value" \
  "MIGRATION_ALLOW_DESTRUCTIVE=1" \
  "DB_PASSWORD=changed"; do
  new_case "settings with $change"
  with_current
  write_parameters "$change"
  run deploy "$NEW"
  check "fails" failed
  check "does not touch the app" not_called "stop\|start\|migrate\|dump"
  check "does not print secrets" no_secret
done

new_case "incomplete settings"
with_current
python3 -I -c 'import json, sys
path = sys.argv[1]
data = json.load(open(path))
data["NextToken"] = "more"
json.dump(data, open(path, "w"))' "$FAKE/parameters.json"
run deploy "$NEW"
check "fails" failed
check "does not touch the app" not_called "stop\|start\|migrate\|dump"

new_case "not enough disk space"
with_current
MIN_FREE_KB=999999999999 run deploy "$NEW"
check "fails" failed
check "stops before pulling images" not_called "pull"

for invalid in "" "abc" "$NEW; id" "${NEW^^}"; do
  new_case "commit '$invalid'"
  with_current
  run deploy "$invalid"
  check "is refused" failed
  check "does nothing" test ! -s "$FAKE/calls"
done

new_case "database not set up"
run deploy "$NEW"
check "is refused" failed
check "does nothing" test ! -s "$FAKE/calls"

new_case "two operations at once"
with_current
touch "$FAKE/slow-dump"
bash "$SCRIPTS/staging.sh" backup > "$FAKE/backup-output" 2>&1 &
backup_pid=$!
for _ in {1..50}; do
  [[ -e "$FAKE/dump-started" ]] && break
  sleep 0.1
done
run deploy "$NEW"
check "refuses the deploy" says "Another deploy or backup is still running"
check "does not start the deploy" not_called "check-pending"
check "lets the backup finish" wait "$backup_pid"
check "reports the backup" test "$(tail -n 1 "$FAKE/calls")" = "metric BackupSucceeded 1"

new_case "deploy stopped during its backup"
with_current
echo "PENDING_MIGRATIONS=1" > "$FAKE/pending"
touch "$FAKE/slow-dump"
bash "$SCRIPTS/staging.sh" deploy "$NEW" > "$FAKE/output" 2>&1 &
deploy_pid=$!
for _ in {1..50}; do
  [[ -e "$FAKE/dump-started" ]] && break
  sleep 0.1
done
kill -TERM "$deploy_pid"
status=0
wait "$deploy_pid" || status=$?
check "reports the signal" test "$status" = 143
check "does not migrate" not_called "migrate"
check "starts the old app again" test "$(tail -n 1 "$FAKE/calls")" = "start a"
check "keeps the current release" current_is "$OLD"

new_case "scheduled backup failure"
with_current
touch "$FAKE/fail-upload"
run backup
check "fails" failed
check "reports it without stopping the app" calls_are "dump,upload,metric BackupSucceeded 0"

new_health_case() {
  new_case "$1"
  with_current
  echo "$2" > "$FAKE/disk-used"
  MEMINFO_FILE="$FAKE/meminfo"
  printf 'MemTotal: 4000 kB\nMemFree: 100 kB\nMemAvailable: %s kB\nCached: 900 kB\n' "$3" > "$MEMINFO_FILE"
}

new_health_case "health report" 42 1000
run health
check "reports a healthy API, disk and memory" calls_are \
  "metric ApiHealthy 1,metric DiskUsedPercent 42,metric MemoryUsedPercent 75"
touch "$FAKE/fail-curl"
: > "$FAKE/calls"
run health
check "still reports disk and memory for an unhealthy API" calls_are \
  "metric ApiHealthy 0,metric DiskUsedPercent 42,metric MemoryUsedPercent 75"

new_health_case "health report at the limits" 100 0
run health
check "reports a full disk and memory" calls_are \
  "metric ApiHealthy 1,metric DiskUsedPercent 100,metric MemoryUsedPercent 100"

new_health_case "health report without disk usage" 42 1000
touch "$FAKE/fail-df"
run health
check "succeeds" succeeded
check "reports the rest" calls_are "metric ApiHealthy 1,metric MemoryUsedPercent 75"
check "says what is missing" says "Could not report DiskUsedPercent"

new_health_case "health report with unreadable disk usage" "-" 1000
run health
check "does not send a wrong value" calls_are "metric ApiHealthy 1,metric MemoryUsedPercent 75"

new_health_case "health report without available memory" 42 1000
sed -i '/MemAvailable/d' "$MEMINFO_FILE"
run health
check "succeeds" succeeded
check "reports the rest" calls_are "metric ApiHealthy 1,metric DiskUsedPercent 42"
check "says what is missing" says "Could not report MemoryUsedPercent"

new_health_case "health report when a usage metric is refused" 42 1000
echo DiskUsedPercent > "$FAKE/fail-metric"
run health
check "succeeds" succeeded
check "still tries every metric" calls_are \
  "metric ApiHealthy 1,metric DiskUsedPercent 42,metric MemoryUsedPercent 75"

new_health_case "health report when the API metric is refused" 42 1000
echo ApiHealthy > "$FAKE/fail-metric"
run health
check "fails" failed

new_init_case() {
  new_case "$1"
  cat > "$FAKE/init.json" << 'JSON'
{"Parameters": [
  {"Name": "/taskmanly/staging/init/SUPER_ADMIN_EMAIL", "Value": "admin@example.test"},
  {"Name": "/taskmanly/staging/init/SUPER_ADMIN_USERNAME", "Value": "admin"},
  {"Name": "/taskmanly/staging/init/SUPER_ADMIN_PASSWORD", "Value": "init-secret"}
]}
JSON
}

new_init_case "first setup"
run init "$NEW"
check "succeeds" succeeded
check "sets up the database before the app" calls_are "start b,init-database admin@example.test,start b"
check "records the release" current_is "$NEW"
check "does not save the admin password in the app settings" bash -c \
  '! grep -q SUPER_ADMIN "$STAGING_HOME/current/app.env"'
check "does not print the admin password" bash -c '! grep -q init-secret "$FAKE/output"'
: > "$FAKE/calls"
run init "$NEXT"
check "refuses a second setup" failed
check "does nothing in the second setup" test ! -s "$FAKE/calls"

new_init_case "first setup with an existing volume"
touch "$FAKE/volume-exists"
run init "$NEW"
check "is refused" failed
check "does nothing" test ! -s "$FAKE/calls"

new_init_case "failed first setup"
touch "$FAKE/fail-init"
run init "$NEW"
check "fails" failed
check "is not marked as set up" missing "$STAGING_HOME/initialized"
check "does not start the app" calls_are "start b,init-database admin@example.test"

new_case "server command"
with_current
timeout 30 bash "$SCRIPTS/taskmanly-staging.sh" deploy "$NEW" > "$FAKE/output" 2>&1
status=$?
check "runs the script from the image" succeeded
check "deploys the commit" current_is "$NEW"
for arguments in "backup" "deploy abc" "allow-retry $NEW"; do
  : > "$FAKE/calls"
  status=0
  read -r -a words <<< "$arguments"
  bash "$SCRIPTS/taskmanly-staging.sh" "${words[@]}" > "$FAKE/output" 2>&1 || status=$?
  check "refuses '$arguments'" failed
  check "does nothing for '$arguments'" test ! -s "$FAKE/calls"
done

for image in found missing denied; do
  new_case "ECR image is $image"
  echo "$image" > "$FAKE/ecr-image"
  status=0
  result="$(bash "$SCRIPTS/ecr-image-exists.sh" back-task "$NEW" 2> "$FAKE/output")" || status=$?
  case "$image" in
    found) check "returns true" test "$status:$result" = "0:true" ;;
    missing) check "returns false" test "$status:$result" = "0:false" ;;
    denied) check "fails" test "$status:$result" = "1:" ;;
  esac
done

new_case "latest commit check"
printf '%s\trefs/heads/develop-v2\n' "$NEW" > "$FAKE/head"
check "accepts the latest commit" test \
  "$(bash "$SCRIPTS/is-latest-commit.sh" url develop-v2 "$NEW")" = true
check "finds an old commit" test \
  "$(bash "$SCRIPTS/is-latest-commit.sh" url develop-v2 "$OLD")" = false
rm "$FAKE/head"
status=0
bash "$SCRIPTS/is-latest-commit.sh" url develop-v2 "$NEW" > "$FAKE/output" 2>&1 || status=$?
check "fails when the branch cannot be read" failed

run_ssm() {
  new_case "SSM status $1"
  tr ',' '\n' <<< "$1" > "$FAKE/statuses"
  status=0
  POLL_SECONDS=0 MAX_POLLS="$(wc -l < "$FAKE/statuses")" \
    bash "$SCRIPTS/run-ssm-deploy.sh" "${2-$NEW}" i-123 > "$FAKE/output" 2>&1 || status=$?
}

run_ssm "error,Pending,InProgress,Delayed,Success"
check "waits for success" succeeded
check "sends only the commit to the deploy document" grep -q \
  -- "--document-name TaskmanlyStagingDeploy --instance-ids i-123 --parameters CommitSha=$NEW " "$FAKE/calls"
for result in Failed Cancelled TimedOut DeliveryTimedOut Undeliverable SomethingNew; do
  run_ssm "InProgress,$result"
  check "fails" failed
  check "stops at that status" says "ended with status $result"
done
run_ssm "InProgress,InProgress"
check "fails when it never finishes" failed
run_ssm "Success" "abc"
check "refuses a short commit" failed
check "does not call SSM" test ! -s "$FAKE/calls"

echo "$passed checks passed, $failures failed in $case_number cases"
((failures == 0))
