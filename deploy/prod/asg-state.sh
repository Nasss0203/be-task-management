#!/usr/bin/env bash
set -euo pipefail

group="$1"

fail() {
  echo "$1" >&2
  exit 1
}

read -r template_id version desired <<< "$(aws autoscaling describe-auto-scaling-groups \
  --auto-scaling-group-names "$group" \
  --query 'AutoScalingGroups[0].[LaunchTemplate.LaunchTemplateId,LaunchTemplate.Version,DesiredCapacity]' \
  --output text)"

[[ "$template_id" =~ ^lt-[0-9a-f]+$ ]] || fail "Auto Scaling group $group has no launch template"
[[ "$version" =~ ^[0-9]+$ ]] ||
  fail "Auto Scaling group $group uses launch template version $version. Set a version number so AutoRollback can work"
if [[ ! "$desired" =~ ^[0-9]+$ ]] || ((desired == 0)); then
  fail "Auto Scaling group $group is paused (desired capacity $desired)"
fi

instance_id="$(aws autoscaling describe-auto-scaling-groups --auto-scaling-group-names "$group" \
  --query "AutoScalingGroups[0].Instances[?LifecycleState=='InService' && HealthStatus=='Healthy'].InstanceId | [0]" \
  --output text)"
[[ "$instance_id" =~ ^i-[0-9a-f]+$ ]] || fail "Auto Scaling group $group has no healthy instance in service"

running="$(aws autoscaling describe-instance-refreshes --auto-scaling-group-name "$group" \
  --query "length(InstanceRefreshes[?contains(['Pending','InProgress','Cancelling','RollbackInProgress','Baking'], Status)])" \
  --output text)"
[[ "$running" == 0 ]] || fail "Another instance refresh is still running in $group"

echo "template_id=$template_id"
echo "version=$version"
echo "instance_id=$instance_id"
