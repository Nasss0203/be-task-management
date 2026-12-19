#!/usr/bin/env bash
set -euo pipefail

sha="$1"
tag="$2"
instance_id="$3"
db_instance="$4"
db_host="$5"
repository_uri="$6"
keep_snapshots="${KEEP_SNAPSHOTS:-3}"
here="$(cd "$(dirname "$0")" && pwd)"

output="$(bash "$here/run-ssm.sh" check "$sha" "$instance_id" "$db_host" "$repository_uri")"
echo "$output"
pending="$(sed -n 's/^PENDING_MIGRATIONS=\([0-9][0-9]*\)\s*$/\1/p' <<< "$output" | tail -n 1)"
if [[ -z "$pending" ]]; then
  echo "Could not read the number of pending migrations" >&2
  exit 1
fi
if ((pending == 0)); then
  echo "No pending migrations"
  exit 0
fi

snapshot="$db_instance-pre-${tag//./-}"
if ! aws rds describe-db-snapshots --db-snapshot-identifier "$snapshot" > /dev/null 2>&1; then
  aws rds create-db-snapshot --db-instance-identifier "$db_instance" \
    --db-snapshot-identifier "$snapshot" > /dev/null
fi
echo "Waiting for snapshot $snapshot"
aws rds wait db-snapshot-available --db-snapshot-identifier "$snapshot"

bash "$here/run-ssm.sh" migrate "$sha" "$instance_id" "$db_host" "$repository_uri"

old_snapshots="$(aws rds describe-db-snapshots --db-instance-identifier "$db_instance" --snapshot-type manual \
  --query "reverse(sort_by(DBSnapshots[?starts_with(DBSnapshotIdentifier, '$db_instance-pre-')], &SnapshotCreateTime))[$keep_snapshots:].DBSnapshotIdentifier" \
  --output text)"
for old in $old_snapshots; do
  if [[ "$old" != None ]]; then
    aws rds delete-db-snapshot --db-snapshot-identifier "$old" > /dev/null
    echo "Deleted old snapshot $old"
  fi
done
