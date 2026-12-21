#!/usr/bin/env bash
# Provision and verify the nightly backup toolchain on a GitHub ubuntu-24.04 runner.
#
# PostgreSQL 17 client tools come from the official PGDG apt repository. The
# repository signing key is taken from Ubuntu's own `postgresql-common` package
# (installed from the signed Ubuntu archive), its fingerprint is checked against
# the published PGDG fingerprint, and the source is restricted to that key with
# Signed-By. Any mismatch or missing tool stops the job.
set -euo pipefail

readonly PGDG_FINGERPRINT=B97B0AFCAA1A47F044F244A07FCC7D46ACCC4CF8
readonly PG_MAJOR=17
readonly KEY_SOURCE=/usr/share/postgresql-common/pgdg/apt.postgresql.org.asc
readonly KEYRING=/etc/apt/keyrings/pgdg.asc
readonly SOURCES=/etc/apt/sources.list.d/pgdg.sources

. /etc/os-release
if [[ "${ID:-}" != ubuntu || "${VERSION_CODENAME:-}" != noble ]]; then
  echo "::error title=Backup tooling::Expected Ubuntu 24.04 (noble); found ${ID:-unknown} ${VERSION_CODENAME:-unknown}."
  exit 1
fi
arch=$(dpkg --print-architecture)

apt_get() { sudo apt-get -o Acquire::Retries=3 "$@"; }
export DEBIAN_FRONTEND=noninteractive

apt_get update
apt_get install --no-install-recommends -y ca-certificates gnupg postgresql-common age jq

test -s "$KEY_SOURCE" || { echo "::error title=Backup tooling::PGDG key not found in postgresql-common."; exit 1; }
gnupg_home=$(mktemp -d)
trap 'rm -rf "$gnupg_home"' EXIT
mapfile -t primary < <(GNUPGHOME="$gnupg_home" gpg --batch --with-colons --show-keys "$KEY_SOURCE" \
  | awk -F: '$1 == "pub" { want = 1; next } want && $1 == "fpr" { print $10; want = 0 }')
if [[ ${#primary[@]} -ne 1 || "${primary[0]}" != "$PGDG_FINGERPRINT" ]]; then
  echo '::error title=Backup tooling::PGDG signing key fingerprint did not match the expected value.'
  exit 1
fi

sudo install -d -m 0755 /etc/apt/keyrings
sudo install -m 0644 "$KEY_SOURCE" "$KEYRING"
printf '%s\n' \
  'Types: deb' \
  'URIs: https://apt.postgresql.org/pub/repos/apt' \
  "Suites: ${VERSION_CODENAME}-pgdg" \
  'Components: main' \
  "Architectures: ${arch}" \
  "Signed-By: ${KEYRING}" | sudo tee "$SOURCES" > /dev/null

apt_get update
apt_get install --no-install-recommends -y "postgresql-client-${PG_MAJOR}"

bin=/usr/lib/postgresql/${PG_MAJOR}/bin
for tool in psql pg_dump pg_restore; do
  version=$("$bin/$tool" --version)
  if [[ ! "$version" =~ \ ${PG_MAJOR}\.[0-9]+ ]]; then
    echo "::error title=Backup tooling::$tool is not PostgreSQL ${PG_MAJOR}: $version"
    exit 1
  fi
  echo "$version"
done
age --version
aws --version
jq --version
