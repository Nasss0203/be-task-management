#!/usr/bin/env bash
set -euo pipefail

args="$*"
printf '%s\n' "$args" >> "$FAKE/calls"

answer() {
  if [[ -e "$FAKE/$1" ]]; then cat "$FAKE/$1"; fi
}

next_line() {
  local line
  line="$(head -n 1 "$FAKE/$1")"
  sed -i '1d' "$FAKE/$1"
  echo "$line"
}

case "$args" in
  "autoscaling describe-auto-scaling-groups "*"Instances"*) answer instance ;;
  "autoscaling describe-auto-scaling-groups "*) answer group ;;
  "autoscaling describe-instance-refreshes "*"--instance-refresh-ids "*)
    status="$(next_line refresh-statuses)"
    if [[ "$status" == error ]]; then exit 254; fi
    printf '%s\t50\t%s\n' "$status" "reason for $status"
    ;;
  "autoscaling describe-instance-refreshes "*) answer running ;;
  "autoscaling start-instance-refresh "*) echo "refresh-1" ;;
  "ecr describe-images "*)
    tag="$(sed -n 's/.*imageTag=\([^ ]*\).*/\1/p' <<< "$args")"
    if [[ -e "$FAKE/fail-ecr" ]]; then
      echo "An error occurred (AccessDeniedException) when calling DescribeImages" >&2
      exit 254
    elif [[ -e "$FAKE/digest-$tag" ]]; then
      cat "$FAKE/digest-$tag"
    else
      echo "An error occurred (ImageNotFoundException) when calling DescribeImages" >&2
      exit 254
    fi
    ;;
  "ecr batch-get-image "*) echo '{"manifest":true}' ;;
  "ecr put-image "*) ;;
  "ec2 create-launch-template-version "*)
    sed -n 's/.*"UserData":"\([^"]*\)".*/\1/p' <<< "$args" | base64 -d > "$FAKE/user-data"
    echo 8
    ;;
  "ssm send-command "*) echo "command-$(grep -c 'ssm send-command' "$FAKE/calls")" ;;
  "ssm get-command-invocation "*"--query Status "*)
    action="$(grep 'ssm send-command' "$FAKE/calls" | tail -n 1)"
    action="${action#*Action=}"
    if [[ -e "$FAKE/fail-${action%%,*}" ]]; then
      echo Failed
    else
      echo Success
    fi
    ;;
  "ssm get-command-invocation "*)
    if [[ "$(grep 'ssm send-command' "$FAKE/calls" | tail -n 1)" == *"Action=check"* ]]; then
      printf 'PENDING_MIGRATIONS=%s\n\t\n' "$(cat "$FAKE/pending")"
    else
      printf 'migrated\n\t\n'
    fi
    ;;
  "rds describe-db-snapshots --db-snapshot-identifier "*) [[ -e "$FAKE/snapshot-exists" ]] ;;
  "rds describe-db-snapshots "*) answer old-snapshots ;;
  "rds create-db-snapshot "* | "rds wait "* | "rds delete-db-snapshot "*) ;;
  *)
    echo "Unexpected aws call: $args" >&2
    exit 99
    ;;
esac
