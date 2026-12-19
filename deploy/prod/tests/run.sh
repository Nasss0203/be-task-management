#!/usr/bin/env bash
set -uo pipefail

SCRIPTS="$(cd "$(dirname "$0")/.." && pwd)"
root="$(mktemp -d)"
trap 'rm -rf -- "$root"' EXIT
mkdir "$root/bin"
cp "$SCRIPTS/tests/fake-aws.sh" "$root/bin/aws"
chmod +x "$root/bin/aws"
PATH="$root/bin:$PATH"
export PATH FAKE POLL_SECONDS=0

SHA="$(printf 'b%.0s' {1..40})"
REPOSITORY="123456789012.dkr.ecr.ap-southeast-1.amazonaws.com/back-task"
DB_HOST="taskmanly-prod.abc.ap-southeast-1.rds.amazonaws.com"
failures=0
passed=0
case_number=0
status=0

new_case() {
  case_number=$((case_number + 1))
  title="$1"
  FAKE="$root/case-$case_number"
  mkdir -p "$FAKE"
  : > "$FAKE/calls"
  printf 'lt-0abc\t7\t2\n' > "$FAKE/group"
  echo "i-0123" > "$FAKE/instance"
  echo 0 > "$FAKE/running"
}

run() {
  status=0
  timeout 30 bash "$SCRIPTS/$1" "${@:2}" > "$FAKE/output" 2>&1 || status=$?
}

check() {
  if "${@:2}"; then
    passed=$((passed + 1))
  else
    failures=$((failures + 1))
    echo "FAILED: $title: $1"
    sed 's/^/  /' "$FAKE/output"
    echo "  calls: $(tr '\n' ';' < "$FAKE/calls")"
  fi
}

succeeded() { ((status == 0)); }
failed() { ((status != 0 && status != 99 && status != 124)); }
called() { grep -qF -- "$1" "$FAKE/calls"; }
not_called() { ! grep -qF -- "$1" "$FAKE/calls"; }
says() { grep -qF -- "$1" "$FAKE/output"; }

new_case "healthy Auto Scaling group"
run asg-state.sh taskmanly-prod
check "succeeds" succeeded
check "prints the template, version and instance" test \
  "$(cat "$FAKE/output")" = $'template_id=lt-0abc\nversion=7\ninstance_id=i-0123'

for group in $'lt-0abc\t$Latest\t2' $'lt-0abc\t$Default\t2' $'lt-0abc\t7\t0' $'None\tNone\tNone'; do
  new_case "Auto Scaling group '$group'"
  printf '%s\n' "$group" > "$FAKE/group"
  run asg-state.sh taskmanly-prod
  check "is refused" failed
done

new_case "Auto Scaling group without a healthy instance"
echo None > "$FAKE/instance"
run asg-state.sh taskmanly-prod
check "is refused" failed

new_case "Auto Scaling group with a running refresh"
echo 1 > "$FAKE/running"
run asg-state.sh taskmanly-prod
check "is refused" failed
check "says why" says "Another instance refresh"

new_case "image already in ECR"
echo "sha256:aaa" > "$FAKE/digest-$SHA"
run ecr-image-exists.sh back-task "$SHA"
check "returns true" test "$status:$(cat "$FAKE/output")" = "0:true"

new_case "image missing from ECR"
run ecr-image-exists.sh back-task "$SHA"
check "returns false" test "$status:$(cat "$FAKE/output")" = "0:false"

new_case "ECR cannot be read"
touch "$FAKE/fail-ecr"
run ecr-image-exists.sh back-task "$SHA"
check "fails" failed
check "says why" says "Could not check ECR"

new_case "new version tag"
echo "sha256:aaa" > "$FAKE/digest-$SHA"
run tag-image.sh back-task "$SHA" v1.2.0
check "succeeds" succeeded
check "puts the version tag" called "ecr put-image --repository-name back-task --image-tag v1.2.0"

new_case "version tag on the same image"
echo "sha256:aaa" > "$FAKE/digest-$SHA"
echo "sha256:aaa" > "$FAKE/digest-v1.2.0"
run tag-image.sh back-task "$SHA" v1.2.0
check "succeeds" succeeded
check "does not tag again" not_called "put-image"

new_case "version tag on another image"
echo "sha256:aaa" > "$FAKE/digest-$SHA"
echo "sha256:bbb" > "$FAKE/digest-v1.2.0"
run tag-image.sh back-task "$SHA" v1.2.0
check "fails" failed
check "does not move the tag" not_called "put-image"

new_case "version tag for a missing image"
run tag-image.sh back-task "$SHA" v1.2.0
check "fails" failed
check "does not tag" not_called "put-image"

new_case "release without pending migrations"
echo 0 > "$FAKE/pending"
run migrate.sh "$SHA" v1.2.0 i-0123 taskmanly-prod "$DB_HOST" "$REPOSITORY"
check "succeeds" succeeded
check "checks with the tools image of the commit" called \
  "--parameters Action=check,CommitSha=$SHA,DbHost=$DB_HOST,ImageRepository=$REPOSITORY"
check "does not take a snapshot" not_called "create-db-snapshot"
check "does not migrate" not_called "Action=migrate"

new_case "release with pending migrations"
echo 2 > "$FAKE/pending"
printf 'taskmanly-prod-pre-v1-0-0\ttaskmanly-prod-pre-v0-9-0\n' > "$FAKE/old-snapshots"
run migrate.sh "$SHA" v1.2.0 i-0123 taskmanly-prod "$DB_HOST" "$REPOSITORY"
check "succeeds" succeeded
check "takes a snapshot named after the tag" called \
  "rds create-db-snapshot --db-instance-identifier taskmanly-prod --db-snapshot-identifier taskmanly-prod-pre-v1-2-0"
check "migrates after the snapshot is ready" test \
  "$(grep -n 'rds wait' "$FAKE/calls" | cut -d: -f1)" -lt "$(grep -n 'Action=migrate' "$FAKE/calls" | cut -d: -f1)"
check "keeps the newest three snapshots" called "[3:].DBSnapshotIdentifier"
check "deletes the older ones" test "$(grep -c 'delete-db-snapshot' "$FAKE/calls")" = 2

new_case "retry after a failed migration"
echo 1 > "$FAKE/pending"
touch "$FAKE/snapshot-exists"
run migrate.sh "$SHA" v1.2.0 i-0123 taskmanly-prod "$DB_HOST" "$REPOSITORY"
check "succeeds" succeeded
check "reuses the snapshot" not_called "create-db-snapshot"

new_case "migration check failure"
echo 1 > "$FAKE/pending"
touch "$FAKE/fail-check"
run migrate.sh "$SHA" v1.2.0 i-0123 taskmanly-prod "$DB_HOST" "$REPOSITORY"
check "fails" failed
check "does not take a snapshot" not_called "create-db-snapshot"

new_case "migration failure"
echo 1 > "$FAKE/pending"
printf 'taskmanly-prod-pre-v1-0-0\n' > "$FAKE/old-snapshots"
touch "$FAKE/fail-migrate"
run migrate.sh "$SHA" v1.2.0 i-0123 taskmanly-prod "$DB_HOST" "$REPOSITORY"
check "fails" failed
check "took the snapshot first" called "create-db-snapshot"
check "keeps every snapshot" not_called "delete-db-snapshot"

new_case "unreadable migration count"
echo "abc" > "$FAKE/pending"
run migrate.sh "$SHA" v1.2.0 i-0123 taskmanly-prod "$DB_HOST" "$REPOSITORY"
check "fails" failed
check "does not migrate" not_called "Action=migrate"

new_case "new launch template version"
run new-launch-template-version.sh lt-0abc 7 "$REPOSITORY:$SHA" "$DB_HOST" redis.example.cache.amazonaws.com v1.2.0
check "succeeds" succeeded
check "prints the new version" test "$(cat "$FAKE/output")" = "version=8"
check "copies the version the group uses" called "--launch-template-id lt-0abc --source-version 7 --version-description v1.2.0"
check "sets the image" grep -qxF "IMAGE=\"$REPOSITORY:$SHA\"" "$FAKE/user-data"
check "sets the database" grep -qxF "DB_HOST=\"$DB_HOST\"" "$FAKE/user-data"
check "sets Redis" grep -qxF 'REDIS_HOST="redis.example.cache.amazonaws.com"' "$FAKE/user-data"
check "leaves no placeholder" bash -c "! grep -q '__' '$FAKE/user-data'"

for arguments in \
  "lt-0abc 7 $REPOSITORY:v1.2.0 $DB_HOST redis.example v1.2.0" \
  "lt-0abc 7 $REPOSITORY:$SHA db|host redis.example v1.2.0" \
  "lt-0abc 7 $REPOSITORY:$SHA $DB_HOST redis\$(id) v1.2.0" \
  "lt-0abc \$Latest $REPOSITORY:$SHA $DB_HOST redis.example v1.2.0"; do
  new_case "launch template with '$arguments'"
  read -r -a words <<< "$arguments"
  run new-launch-template-version.sh "${words[@]}"
  check "is refused" failed
  check "does not call AWS" test ! -s "$FAKE/calls"
done

new_case "successful instance refresh"
printf '%s\n' error Pending InProgress Successful > "$FAKE/refresh-statuses"
MAX_POLLS=4 run instance-refresh.sh taskmanly-prod lt-0abc 8
check "succeeds" succeeded
check "refreshes to the new version" called \
  '--desired-configuration {"LaunchTemplate":{"LaunchTemplateId":"lt-0abc","Version":"8"}}'
check "rolls back on failure" called '"AutoRollback":true'
check "keeps every old server until new ones are healthy" called '"MinHealthyPercentage":100,"MaxHealthyPercentage":200'

for result in RollbackSuccessful RollbackFailed Failed Cancelled SomethingNew; do
  new_case "instance refresh ending with $result"
  printf '%s\n' InProgress RollbackInProgress "$result" > "$FAKE/refresh-statuses"
  MAX_POLLS=3 run instance-refresh.sh taskmanly-prod lt-0abc 8
  check "fails" failed
  check "reports the status" says "ended with status $result"
done

new_case "instance refresh that never ends"
printf '%s\n' InProgress InProgress > "$FAKE/refresh-statuses"
MAX_POLLS=2 run instance-refresh.sh taskmanly-prod lt-0abc 8
check "fails" failed

new_case "instance refresh with a moving version"
run instance-refresh.sh taskmanly-prod lt-0abc '$Latest'
check "is refused" failed
check "does not call AWS" test ! -s "$FAKE/calls"

echo "$passed checks passed, $failures failed in $case_number cases"
((failures == 0))
