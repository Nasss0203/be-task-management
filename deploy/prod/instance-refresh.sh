#!/usr/bin/env bash
set -euo pipefail

group="$1"
template_id="$2"
version="$3"
poll_seconds="${POLL_SECONDS:-30}"
max_polls="${MAX_POLLS:-100}"

if [[ ! "$version" =~ ^[0-9]+$ ]]; then
  echo "The launch template version must be a number" >&2
  exit 2
fi

refresh_id="$(aws autoscaling start-instance-refresh --auto-scaling-group-name "$group" \
  --desired-configuration "{\"LaunchTemplate\":{\"LaunchTemplateId\":\"$template_id\",\"Version\":\"$version\"}}" \
  --preferences '{"MinHealthyPercentage":100,"MaxHealthyPercentage":200,"InstanceWarmup":300,"SkipMatching":false,"AutoRollback":true}' \
  --query InstanceRefreshId --output text)"
echo "Instance refresh: $refresh_id"

for ((poll = 1; poll <= max_polls; poll++)); do
  sleep "$poll_seconds"
  if ! result="$(aws autoscaling describe-instance-refreshes --auto-scaling-group-name "$group" \
    --instance-refresh-ids "$refresh_id" \
    --query 'InstanceRefreshes[0].[Status,PercentageComplete,StatusReason]' --output text 2>&1)"; then
    echo "Could not read the refresh status yet" >&2
    continue
  fi
  IFS=$'\t' read -r status percent reason <<< "$result"
  echo "$status ${percent}%"
  case "$status" in
    Successful) exit 0 ;;
    Pending | InProgress | Cancelling | RollbackInProgress | Baking) ;;
    *)
      echo "The instance refresh ended with status $status: $reason" >&2
      exit 1
      ;;
  esac
done

echo "Timed out waiting for the instance refresh. It is still running in AWS" >&2
exit 1
