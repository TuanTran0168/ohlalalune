#!/usr/bin/env bash
# Writes .env.production with new secrets:
#   infra/production/create-environment.sh lounge.example.org
# The voice server gets the address voice.<domain>.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/../.."

readonly TARGET=.env.production
readonly DOMAIN="${1:?give the domain, for example lounge.example.org}"

secret() { openssl rand -hex 24; }

[[ ! -e $TARGET ]] || { echo "$TARGET exists already. Its passwords belong to the data on this machine." >&2; exit 1; }
umask 077
cat > "$TARGET" <<ENVIRONMENT
DOMAIN=$DOMAIN
VOICE_DOMAIN=voice.$DOMAIN
PUBLIC_ADDRESS=https://$DOMAIN
CHAT_ELIGIBILITY=disabled

POSTGRES_USER=ohlalalune
POSTGRES_PASSWORD=$(secret)
POSTGRES_DB=ohlalalune
WALLET_POSTGRES_USER=ohlalalune_wallet
WALLET_POSTGRES_PASSWORD=$(secret)
WALLET_POSTGRES_DB=ohlalalune_wallet
LIVEKIT_API_KEY=ohlalalune
LIVEKIT_API_SECRET=$(secret)
OBJECT_STORE_ACCESS_KEY=ohlalalune
OBJECT_STORE_SECRET_KEY=$(secret)
ORIGINALS_BUCKET=ohlalalune-originals
PUBLISHED_BUCKET=ohlalalune-published
# Browsers know the house by this key: with another one every guest is asked again.
PUSH_PRIVATE_KEY=$(openssl rand -hex 32)

# Reachable from outside: 80, 443 and the two of LiveKit.
LIVEKIT_TCP_PORT=7881
LIVEKIT_UDP_PORT=7882

# Only on this machine, for tools over an SSH tunnel.
LIVEKIT_PORT=7880
LOUNGE_PORT=8300
POSTGRES_PORT=25432
KAFKA_PORT=29092
REDIS_PORT=26379
OBJECT_STORE_PORT=8333
GRAFANA_PORT=3030
ENVIRONMENT
echo "wrote $TARGET, readable only by you"
