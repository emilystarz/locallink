#!/usr/bin/env bash
# Encrypts staged copies of third-party pages before they are committed to the (public) research-staging branch,
# and decrypts them in the research workspace. Copies of other sites' pages must never be readable in the public repo.
#   encrypt:  scripts/staging-crypt.sh enc <file>      -> <file>.enc (and removes <file>)   [runs in GitHub Actions]
#   decrypt:  scripts/staging-crypt.sh dec <file.enc> [out]                                 [needs the private key]
# Hybrid scheme: a random AES-256 key per file, wrapped with the RSA public key in scripts/staging-public.pem.
# The private key lives only in the research workspace (~/.locallink-keys/staging-private.pem), never in git.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
case "$1" in
  enc)
    f="$2"; k="$(mktemp)"; openssl rand -hex 32 > "$k"
    openssl pkeyutl -encrypt -pubin -inkey "$HERE/staging-public.pem" -pkeyopt rsa_padding_mode:oaep -in "$k" -out "$f.key"
    openssl enc -aes-256-cbc -pbkdf2 -salt -pass "file:$k" -in "$f" -out "$f.body"
    { printf 'LLENC1\n'; base64 -w0 "$f.key"; printf '\n'; base64 -w0 "$f.body"; printf '\n'; } > "$f.enc"
    rm -f "$k" "$f.key" "$f.body" "$f" ;;
  dec)
    f="$2"; out="${3:-${f%.enc}}"; KEY="${LOCALLINK_STAGING_KEY:-$HOME/.locallink-keys/staging-private.pem}"
    [ "$(head -1 "$f")" = LLENC1 ] || { echo "not an LLENC1 file: $f" >&2; exit 2; }
    t="$(mktemp -d)"; sed -n 2p "$f" | base64 -d > "$t/key"; sed -n 3p "$f" | base64 -d > "$t/body"
    openssl pkeyutl -decrypt -inkey "$KEY" -pkeyopt rsa_padding_mode:oaep -in "$t/key" -out "$t/k"
    openssl enc -d -aes-256-cbc -pbkdf2 -pass "file:$t/k" -in "$t/body" -out "$out"; rm -rf "$t" ;;
  *) echo "usage: $0 enc|dec <file> [out]" >&2; exit 1 ;;
esac
