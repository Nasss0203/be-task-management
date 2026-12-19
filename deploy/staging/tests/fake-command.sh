#!/usr/bin/env bash
set -euo pipefail

name="$(basename "$0")"
args="$*"

fails() {
  [[ -e "$FAKE/fail-$1" ]]
}

record() {
  printf '%s\n' "$*" >> "$FAKE/calls"
}

run_compose() {
  local release commit
  release="$(sed -n 's/.*--project-directory \([^ ]*\) .*/\1/p' <<< "$args")"
  commit="$(cat "$release/sha")"
  case "$args" in
    *" config --quiet")
      printf '%s' "$DB_PASSWORD" > "$FAKE/seen-db-password"
      ! fails config
      ;;
    *pending-migrations.ts*)
      record "check-pending ${commit:0:1}"
      ! fails pending || exit 1
      cat "$FAKE/pending"
      ;;
    *"npm run migration:run"*)
      record "migrate ${commit:0:1}"
      if fails migrate; then exit 1; fi
      echo "PENDING_MIGRATIONS=0" > "$FAKE/pending"
      ;;
    *"npm run db:init"*)
      record "init-database ${SUPER_ADMIN_EMAIL}"
      ! fails init
      ;;
    *"exec pg_dump"*)
      record "dump"
      if [[ -e "$FAKE/slow-dump" ]]; then
        touch "$FAKE/dump-started"
        sleep 3
      fi
      ! fails dump || exit 1
      echo "database dump"
      ;;
    *"pg_restore --list"*)
      cat > /dev/null
      ! fails dump-list
      ;;
    *" stop app")
      record "stop"
      ;;
    *" up --detach"*)
      record "start ${commit:0:1}"
      [[ ! -e "$FAKE/unhealthy-${commit:0:1}" ]]
      ;;
    *)
      echo "Unexpected compose call: $args" >&2
      exit 99
      ;;
  esac
}

run_docker() {
  case "$args" in
    "compose "*) run_compose ;;
    *" login "*) cat > /dev/null ;;
    *" pull "*)
      record "pull"
      ! fails pull
      ;;
    "create "*) echo "container" ;;
    "cp "*) cp "$FAKE_REPO/${2#container:/app/}" "$3" ;;
    "rm "*) ;;
    "image ls "*) if [[ -e "$FAKE/images" ]]; then cat "$FAKE/images"; fi ;;
    "image rm "*) record "remove-image ${3##*:}" ;;
    "volume ls "*) if [[ -e "$FAKE/volume-exists" ]]; then echo "volume"; fi ;;
    *)
      echo "Unexpected docker call: $args" >&2
      exit 99
      ;;
  esac
}

run_aws() {
  case "$args" in
    "ecr get-login-password "*) echo "token" ;;
    "ecr describe-images "*)
      case "$(cat "$FAKE/ecr-image")" in
        found) echo "sha256:abc" ;;
        missing)
          echo "An error occurred (ImageNotFoundException) when calling DescribeImages" >&2
          exit 254
          ;;
        *)
          echo "An error occurred (AccessDeniedException) when calling DescribeImages" >&2
          exit 254
          ;;
      esac
      ;;
    "ssm get-parameters-by-path "*"--path /taskmanly/staging/init "*) cat "$FAKE/init.json" ;;
    "ssm get-parameters-by-path "*)
      ! fails parameters || exit 254
      cat "$FAKE/parameters.json"
      ;;
    "s3 cp "*)
      record "upload"
      ! fails upload || exit 1
      wc -c < "$3" | tr -d ' ' > "$FAKE/uploaded-size"
      ;;
    "s3api head-object "*)
      if fails upload-size; then echo 1; else cat "$FAKE/uploaded-size"; fi
      ;;
    "cloudwatch put-metric-data "*)
      record "metric $(sed -n 's/.*--metric-name \([^ ]*\) --value \([^ ]*\).*/\1 \2/p' <<< "$args")"
      [[ ! -e "$FAKE/fail-metric" || "$args" != *"--metric-name $(cat "$FAKE/fail-metric") "* ]]
      ;;
    "ssm send-command "*)
      record "send $args"
      echo "command-id"
      ;;
    "ssm get-command-invocation "*"--query Status "*)
      status="$(head -n 1 "$FAKE/statuses")"
      sed -i '1d' "$FAKE/statuses"
      if [[ "$status" == "error" ]]; then exit 254; fi
      echo "$status"
      ;;
    "ssm get-command-invocation "*) echo "output" ;;
    *)
      echo "Unexpected aws call: $args" >&2
      exit 99
      ;;
  esac
}

case "$name" in
  docker) run_docker "$@" ;;
  aws) run_aws "$@" ;;
  git) if [[ -e "$FAKE/head" ]]; then cat "$FAKE/head"; fi ;;
  df)
    ! fails df || exit 1
    case "$args" in
      "--output=avail "*) printf 'Avail\n99999999\n' ;;
      "--output=pcent "*) printf 'Use%%\n %s%%\n' "$(cat "$FAKE/disk-used")" ;;
      *) exit 99 ;;
    esac
    ;;
  curl) [[ ! -e "$FAKE/fail-curl" ]] ;;
  *) exit 99 ;;
esac
