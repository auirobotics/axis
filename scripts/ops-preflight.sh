#!/usr/bin/env bash
# Fail-closed presence check for the GitHub `operations` environment.
#
# Usage: bash scripts/ops-preflight.sh KIND:NAME [KIND:NAME ...]
#   KIND is `variable` (GitHub environment variable) or `secret` (environment secret).
#   The workflow maps each entry into the step environment under the same NAME.
#
# Reports only the NAMES of missing or blank entries. Never prints, logs or
# compares values. Exits 1 when anything is missing and 2 on misuse, so a
# misconfigured environment can never produce a green run.
set -euo pipefail
set +x

if (($# == 0)); then
  echo '::error title=Operations preflight::No required configuration names were given.'
  exit 2
fi

missing=0
for spec in "$@"; do
  kind=${spec%%:*}
  name=${spec#*:}
  if [[ "$spec" != *:* || ( "$kind" != variable && "$kind" != secret ) || ! "$name" =~ ^[A-Z][A-Z0-9_]*$ ]]; then
    echo '::error title=Operations preflight::Invalid specification; expected variable:NAME or secret:NAME.'
    exit 2
  fi
  value=${!name-}
  if [[ -z "${value//[[:space:]]/}" ]]; then
    echo "::error title=Missing operations configuration::GitHub environment 'operations' is missing $kind $name."
    missing=1
  fi
  unset value
done

if ((missing)); then
  echo 'Operations preflight failed before any database, storage or Axis job call. Add the names above to the operations environment.'
  exit 1
fi
echo 'Operations preflight passed: every required name is present and non-blank. Values were not validated.'
