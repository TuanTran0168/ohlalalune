#!/bin/sh
# Saves every database once a day and keeps two weeks. `sh /back-up.sh now`
# saves once and ends.
set -eu

KEPT_DAYS=14
A_DAY=86400
AN_HOUR=3600

save() {
  for database in $DATABASES; do
    target="/backups/$database-$(date -u +%Y-%m-%dT%H%M).dump"
    # Written under another name first: a file that is there is complete.
    pg_dump --format=custom --file="$target.part" "$database" || return 1
    mv "$target.part" "$target" || return 1
    echo "saved $target"
  done
  find /backups -name '*.dump' -mtime "+$KEPT_DAYS" -delete
  find /backups -name '*.part' -mtime +1 -delete
}

if [ "${1:-}" = now ]; then
  save
  exit
fi
while true; do
  pause=$A_DAY
  if ! save; then
    echo "the backup failed and is tried again in an hour" >&2
    pause=$AN_HOUR
  fi
  sleep "$pause" &
  wait $!
done
