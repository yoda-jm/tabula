#!/bin/sh
# Runs every fuzz test of pkg/ in turn, each for the time given (default
# 30s), and fails at the end if one found a problem.
#
#   ./scripts/fuzz.sh 2m
set -eu
cd "$(dirname "$0")/.."
time=${1:-30s}
status=0
for file in $(grep -rl --include='*_test.go' '^func Fuzz' pkg); do
  for name in $(sed -n 's/^func \(Fuzz[A-Za-z0-9_]*\)(.*/\1/p' "$file"); do
    echo "== $name (${file%/*})"
    go test -run '^$' -fuzz "^$name\$" -fuzztime "$time" "./${file%/*}" || status=1
  done
done
exit $status
