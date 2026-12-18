#!/usr/bin/env bash
# Add one context pointer under "## Decisions so far" in a wayfinder map issue.
#
#   scripts/wayfinder/add-decision.sh <map-issue-number> "- [Title](url): gist"
#
# Reads the map body right before writing it, refuses to write anything it
# cannot verify (empty body, missing heading, shorter result), and works from
# any working directory: the repo comes from this script's own clone.
set -euo pipefail

if [[ $# -ne 2 ]]; then
  echo "usage: $0 <map-issue-number> \"- [Title](url): gist\"" >&2
  exit 64
fi
map=$1
line=$2

if [[ $line != "- ["* ]]; then
  echo "error: the pointer must start with '- [' (a list item with a linked title)" >&2
  exit 65
fi

cd "$(dirname "$0")"
repo=$(gh repo view --json nameWithOwner --jq .nameWithOwner)

body=$(gh issue view "$map" --repo "$repo" --json body --jq .body)
if [[ -z $body ]]; then
  echo "error: map #$map in $repo has an empty body; nothing written" >&2
  exit 1
fi
if ! grep -qx '## Decisions so far' <<<"$body"; then
  echo "error: map #$map has no '## Decisions so far' heading; nothing written" >&2
  exit 1
fi
if grep -qxF -- "$line" <<<"$body"; then
  echo "map #$map already has this pointer; nothing to do"
  exit 0
fi

# Insert after the last non-blank line of the section, before the next "## ".
new=$(LINE=$line awk '
  { a[NR] = $0 }
  END {
    for (i = 1; i <= NR; i++) if (a[i] == "## Decisions so far") { s = i; break }
    e = NR + 1
    for (i = s + 1; i <= NR; i++) if (a[i] ~ /^## /) { e = i; break }
    j = e - 1
    while (j > s && a[j] ~ /^[[:space:]]*$/) j--
    for (i = 1; i <= j; i++) print a[i]
    print ENVIRON["LINE"]
    for (i = j + 1; i <= NR; i++) print a[i]
  }' <<<"$body")

if (( ${#new} <= ${#body} )); then
  echo "error: the new body is not longer than the old one; nothing written" >&2
  exit 1
fi

tmp=$(mktemp)
trap 'rm -f "$tmp"' EXIT
printf '%s\n' "$new" >"$tmp"
gh issue edit "$map" --repo "$repo" --body-file "$tmp" >/dev/null

if ! gh issue view "$map" --repo "$repo" --json body --jq .body | grep -qxF -- "$line"; then
  echo "error: the pointer is missing after the edit; check map #$map's edit history" >&2
  exit 1
fi
echo "added to map #$map in $repo"
