#!/bin/bash
set -euo pipefail
IMAGE="__IMAGE__"
DB_HOST="__DB_HOST__"
REDIS_HOST="__REDIS_HOST__"
REGION="ap-southeast-1"

dnf install -y docker
systemctl enable --now docker
mkdir -p /opt/app
cd /opt/app
curl -fsS --retry 5 -o rds.pem https://truststore.pki.rds.amazonaws.com/global/global-bundle.pem
(
  umask 077
  aws ssm get-parameters-by-path --region "$REGION" --path /taskmanly/staging \
    --with-decryption --output json |
    python3 -c 'import json,sys; [print(p["Name"].split("/")[-1] + "=" + p["Value"]) for p in json.load(sys.stdin)["Parameters"]]' > app.env
)
aws ecr get-login-password --region "$REGION" |
  docker login --username AWS --password-stdin "${IMAGE%%/*}"
docker run --detach --name app --restart unless-stopped --init \
  --publish 8080:8080 \
  --env-file app.env \
  --env PORT=8080 \
  --env DB_HOST="$DB_HOST" --env DB_PORT=5432 --env DB_SYNCHRONIZE=false \
  --env PGSSLMODE=verify-full --env NODE_EXTRA_CA_CERTS=/rds.pem \
  --env REDIS_HOST="$REDIS_HOST" --env REDIS_PORT=6379 \
  --volume /opt/app/rds.pem:/rds.pem:ro \
  --log-driver awslogs --log-opt awslogs-region="$REGION" \
  --log-opt awslogs-group=/taskmanly/staging \
  --log-opt awslogs-stream="prod-$(hostname)" \
  "$IMAGE"
