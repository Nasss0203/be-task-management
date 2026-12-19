#!/usr/bin/env bash
set -euo pipefail

action="$1"
sha="$2"
instance_id="$3"
db_host="$4"
repository_uri="$5"
poll_seconds="${POLL_SECONDS:-10}"
max_polls="${MAX_POLLS:-180}"

if [[ ! "$sha" =~ ^[0-9a-f]{40}$ ]]; then
  echo "The commit must be a full 40-character SHA" >&2
  exit 2
fi

command_id="$(aws ssm send-command \
  --document-name TaskmanlyProdMigrate \
  --instance-ids "$instance_id" \
  --parameters "Action=$action,CommitSha=$sha,DbHost=$db_host,ImageRepository=$repository_uri" \
  --timeout-seconds 120 \
  --comment "$action $sha" \
  --query Command.CommandId --output text)"
echo "SSM command: $command_id" >&2

print_output() {
  aws ssm get-command-invocation --command-id "$command_id" --instance-id "$instance_id" \
    --query '[StandardOutputContent,StandardErrorContent]' --output text || true
}

for ((poll = 1; poll <= max_polls; poll++)); do
  sleep "$poll_seconds"
  if ! status="$(aws ssm get-command-invocation --command-id "$command_id" \
    --instance-id "$instance_id" --query Status --output text 2>&1)"; then
    echo "Could not read the command status yet" >&2
    continue
  fi
  case "$status" in
    Success)
      print_output
      exit 0
      ;;
    Pending | InProgress | Delayed | Cancelling) ;;
    *)
      print_output >&2
      echo "The $action command ended with status $status" >&2
      exit 1
      ;;
  esac
done

echo "Timed out waiting for the $action command. It may still be running on the server" >&2
exit 1
