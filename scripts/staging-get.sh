#!/usr/bin/env bash
# Workspace helper: fetch one staged file from the research-staging branch and decrypt it if needed.
#   scripts/staging-get.sh <path-on-branch-without-.enc> <local-out>
# e.g. scripts/staging-get.sh staging/ukri-opportunities.tar.gz /tmp/ukri.tgz
#      scripts/staging-get.sh docs/cscuk-masters.txt /tmp/cscuk.txt
set -euo pipefail
p="$1"; out="$2"; HERE="$(cd "$(dirname "$0")" && pwd)"
git -C "$HERE/.." fetch -q origin research-staging:refs/remotes/origin/research-staging
if git -C "$HERE/.." cat-file -e "origin/research-staging:$p.enc" 2>/dev/null; then
  git -C "$HERE/.." show "origin/research-staging:$p.enc" > "$out.enc"; "$HERE/staging-crypt.sh" dec "$out.enc" "$out"; rm -f "$out.enc"
else
  git -C "$HERE/.." show "origin/research-staging:$p" > "$out"
fi
