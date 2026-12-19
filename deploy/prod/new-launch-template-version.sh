#!/usr/bin/env bash
set -euo pipefail

template_id="$1"
source_version="$2"
image="$3"
db_host="$4"
redis_host="$5"
description="$6"
here="$(cd "$(dirname "$0")" && pwd)"

fail() {
  echo "$1" >&2
  exit 1
}

[[ "$image" =~ ^[0-9]{12}\.dkr\.ecr\.[a-z0-9-]+\.amazonaws\.com/[a-z0-9._/-]+:[0-9a-f]{40}$ ]] ||
  fail "Image must be an ECR image tagged with a full commit SHA"
[[ "$db_host" =~ ^[a-z0-9.-]+$ ]] || fail "Database host is not a host name"
[[ "$redis_host" =~ ^[a-z0-9.-]+$ ]] || fail "Redis host is not a host name"
[[ "$source_version" =~ ^[0-9]+$ ]] || fail "Source version must be a number"

user_data="$(sed -e "s|__IMAGE__|$image|" -e "s|__DB_HOST__|$db_host|" \
  -e "s|__REDIS_HOST__|$redis_host|" "$here/user-data.sh")"
if grep -q '__[A-Z_]*__' <<< "$user_data"; then
  fail "User data still has a placeholder"
fi

version="$(aws ec2 create-launch-template-version --launch-template-id "$template_id" \
  --source-version "$source_version" --version-description "$description" \
  --launch-template-data "{\"UserData\":\"$(base64 -w 0 <<< "$user_data")\"}" \
  --query LaunchTemplateVersion.VersionNumber --output text)"
[[ "$version" =~ ^[0-9]+$ ]] || fail "AWS did not return a launch template version"
echo "version=$version"
