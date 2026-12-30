#!/usr/bin/env bash
# Shell sample
set -euo pipefail
IFS=$'\n\t'

readonly SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
export PATH="$HOME/bin:${PATH:-/usr/bin}"
declare -a FILES=("a.txt" 'b c.txt' "$1")
declare -A COLORS=([red]="#ff5370" [blue]='#89ddff')
count=0

usage() {
  cat <<EOF
Usage: ${0##*/} [-v] [-n NUM] <file>...
  Current dir: $(pwd), user: $USER
EOF
  exit "${1:-0}"
}

log() { printf '%s [%5s] %s\n' "$(date +%T)" "$1" "${*:2}" >&2; }

function process_file {
  local file="$1" lines
  if [[ ! -r "$file" || -d $file ]]; then
    log WARN "cannot read: $file"
    return 1
  elif [ "$(wc -l < "$file")" -gt 100 ] && grep -qE '^[[:space:]]*#' "$file"; then
    lines=$(sed -n '1,10p' "$file" | awk -F: '{ print $1 }' | sort -u)
  fi
  echo "${lines:-none}" | tr '[:lower:]' '[:upper:]'
  (( count += 1 ))
}

while getopts ':vn:h' opt; do
  case "$opt" in
    v) VERBOSE=1 ;;
    n) NUM=$OPTARG ;;
    h | \?) usage 2 ;;
    *) break ;;
  esac
done
shift $((OPTIND - 1))

for f in "${FILES[@]}" *.md; do
  process_file "$f" || true
done

until [ "$count" -ge 3 ]; do count=$((count + 1)); done
[[ ${VERBOSE:-0} -eq 1 ]] && log INFO "processed $count files; red=${COLORS[red]}" > /dev/null 2>&1
trap 'rm -f "$TMPFILE"; echo "bye" `date`' EXIT
