#!/usr/bin/env bash
# Check that the architecture note and its translations stay in step.
#
#   scripts/check-architecture.sh
#
# Checks the mechanical part of the AGENTS.md rule for ARCHITECTURE*.md:
# the same sections in the same order, the same Mermaid diagram, the same ADR links,
# relative links that resolve, and a length that fits one A4 page.
# Whether the translations say the same thing is left to review
# (CODING_STANDARDS.md). Works from any working directory.
set -euo pipefail

cd "$(dirname "$0")/.."

files=(ARCHITECTURE.md ARCHITECTURE.en.md ARCHITECTURE.es.md)
source_file=${files[0]}
max_words=650
failures=0

fail() {
  echo "error: $*" >&2
  failures=$((failures + 1))
}

for f in "${files[@]}"; do
  [[ -f $f ]] || { echo "error: $f is missing" >&2; exit 1; }
done

sections() { grep -c '^## ' "$1" || true; }
diagram() { sed -n '/^```mermaid$/,/^```$/p' "$1"; }
adr_links() { grep -o '](docs/adr/[^)]*)' "$1" || true; }
# Headings are translated, so section order is compared through a
# language-neutral fingerprint of each section: its bullet count, whether it
# holds the diagram, and its ADR links.
layout() {
  awk '
    function emit() { if (n) print "section " n ": " bullets " bullets" (mermaid ? ", diagram" : "") adr }
    /^## / { emit(); n++; bullets = 0; mermaid = 0; adr = ""; next }
    /^```mermaid$/ { mermaid = 1 }
    /^- / { bullets++ }
    {
      s = $0
      while (match(s, /\]\(docs\/adr\/[^)]*\)/)) {
        adr = adr " " substr(s, RSTART + 2, RLENGTH - 3)
        s = substr(s, RSTART + RLENGTH)
      }
    }
    END { emit() }
  ' "$1"
}

for f in "${files[@]}"; do
  words=$(wc -w < "$f" | tr -d ' ')
  if (( words > max_words )); then
    fail "$f has $words words; keep it to one A4 page (about $max_words at most)"
  fi

  # Every relative link must resolve; external links and anchors are skipped.
  while IFS= read -r target; do
    target=${target%%#*}
    [[ -z $target || -e $target ]] || fail "$f links to $target, which does not exist"
  done < <(grep -o '](\([^)]*\))' "$f" | sed 's/^](\(.*\))$/\1/' | grep -v -E '^(https?:|mailto:|#)' || true)

  [[ $f == "$source_file" ]] && continue

  [[ $(sections "$f") == "$(sections "$source_file")" ]] ||
    fail "$f has $(sections "$f") sections, $source_file has $(sections "$source_file")"
  [[ $(layout "$f") == "$(layout "$source_file")" ]] ||
    fail "$f has its sections in a different order or shape from $source_file"
  [[ $(diagram "$f") == "$(diagram "$source_file")" ]] ||
    fail "$f has a different Mermaid diagram from $source_file"
  [[ $(adr_links "$f") == "$(adr_links "$source_file")" ]] ||
    fail "$f links to different ADRs, or in a different order, from $source_file"
done

[[ -n $(diagram "$source_file") ]] || fail "$source_file has no Mermaid diagram"

if (( failures > 0 )); then
  echo "$failures problem(s) found; update the translations with the source in the same PR" >&2
  exit 1
fi
echo "ok: ${files[*]} are in step"
