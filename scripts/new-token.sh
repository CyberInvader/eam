#!/bin/sh
set -eu
umask 077
dest=${1:-studio-access.txt}
# Noclobber preserves an existing credential on an accidental second run.
(set -C; openssl rand -hex 48 > "$dest") || { echo "Choose a new token filename." >&2; exit 1; }
digest=$(tr -d '\r\n' < "$dest" | openssl dgst -sha256 -r | awk '{print $1}')
printf 'STUDIO_ACCESS_SHA256=%s\n' "$digest"
