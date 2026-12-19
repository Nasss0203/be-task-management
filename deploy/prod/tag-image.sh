#!/usr/bin/env bash
set -euo pipefail

repository="$1"
sha="$2"
version="$3"

digest_of() {
  aws ecr describe-images --repository-name "$repository" --image-ids "imageTag=$1" \
    --query 'imageDetails[0].imageDigest' --output text
}

source_digest="$(digest_of "$sha")"

if existing="$(digest_of "$version" 2>&1)"; then
  if [[ "$existing" == "$source_digest" ]]; then
    echo "$repository:$version already points to $sha"
    exit 0
  fi
  echo "$repository:$version already points to another image" >&2
  exit 1
elif [[ "$existing" != *"(ImageNotFoundException)"* ]]; then
  echo "Could not check ECR for $version: $existing" >&2
  exit 1
fi

manifest="$(aws ecr batch-get-image --repository-name "$repository" --image-ids "imageTag=$sha" \
  --query 'images[0].imageManifest' --output text)"
aws ecr put-image --repository-name "$repository" --image-tag "$version" \
  --image-manifest "$manifest" > /dev/null
echo "Tagged $repository:$sha as $version"
