#!/usr/bin/env bash
# Writes .env.production from .env.production.example, with new secrets:
#   infra/production/create-environment.sh lounge.example.org
# The voice server gets the address voice.<domain>.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/../.."

readonly EXAMPLE=.env.production.example TARGET=.env.production
readonly EXAMPLE_DOMAIN=lounge.example.org PLACEHOLDER=CHANGE_ME
readonly DOMAIN="${1:?give the domain, for example lounge.example.org}"

# A domain and nothing else: it is written into the file as it is.
[[ $DOMAIN =~ ^[A-Za-z0-9.-]+$ ]] || { echo "'$DOMAIN' is not a domain" >&2; exit 1; }
[[ ! -e $TARGET ]] || { echo "$TARGET exists already. Its passwords belong to the data on this machine." >&2; exit 1; }

# 32 bytes, because that is what the key for notices on phones has to be.
secret() { openssl rand -hex 32; }

umask 077
# The head of the example says how to make this file, which is done here.
while IFS= read -r line || [[ -n $line ]]; do
  line="${line%$'\r'}"
  [[ $line != *"=$PLACEHOLDER" ]] || line="${line%"$PLACEHOLDER"}$(secret)"
  printf '%s\n' "${line//"$EXAMPLE_DOMAIN"/$DOMAIN}"
done < <(sed -n '/^# ====/,$p' "$EXAMPLE") > "$TARGET"
echo "wrote $TARGET, readable only by you"
