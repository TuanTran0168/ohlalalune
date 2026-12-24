#!/bin/sh
# Starts SeaweedFS with one account that may do everything. Everybody else may
# only read published files; the originals stay closed.
set -eu
cat > /tmp/accounts.json <<ACCOUNTS
{
  "identities": [
    { "name": "anonymous", "actions": ["Read:${PUBLISHED_BUCKET}"] },
    {
      "name": "ohlalalune",
      "credentials": [{ "accessKey": "${OBJECT_STORE_ACCESS_KEY}", "secretKey": "${OBJECT_STORE_SECRET_KEY}" }],
      "actions": ["Admin", "Read", "Write", "List", "Tagging"]
    }
  ]
}
ACCOUNTS
# Small volumes, so that the first file does not reserve 30 GB.
exec weed server -dir=/data -ip=127.0.0.1 -ip.bind=0.0.0.0 -s3 -s3.config=/tmp/accounts.json \
  -master.volumeSizeLimitMB=512 -volume.max=0 -master.telemetry=false
