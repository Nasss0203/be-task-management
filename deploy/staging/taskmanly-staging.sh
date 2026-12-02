#!/usr/bin/env bash
set -Eeuo pipefail
umask 077

STAGING_HOME="${STAGING_HOME:-/opt/taskmanly-staging}"

command="${1:-}"
sha="${2:-}"
case "$command" in
  deploy | init) ;;
  *)
    echo "Usage: taskmanly-staging deploy|init <commit-sha>" >&2
    exit 2
    ;;
esac
if [[ ! "$sha" =~ ^[0-9a-f]{40}$ ]]; then
  echo "The commit must be a full 40-character SHA" >&2
  exit 2
fi

source "$STAGING_HOME/host.env"
work="$(mktemp -d)"
container=""
cleanup() {
  if [[ -n "$container" ]]; then
    docker rm "$container" > /dev/null || true
  fi
  rm -rf -- "$work"
}
trap cleanup EXIT

mkdir "$work/docker"
aws ecr get-login-password --region "$AWS_REGION" |
  docker --config "$work/docker" login --username AWS --password-stdin "${ECR_REPOSITORY_URI%%/*}" > /dev/null
tools_image="$ECR_REPOSITORY_URI:tools-$sha"
docker --config "$work/docker" pull --quiet "$tools_image" > /dev/null
container="$(docker create "$tools_image")"
docker cp "$container:/app/deploy/staging/staging.sh" "$work/staging.sh" > /dev/null

bash "$work/staging.sh" "$@"
