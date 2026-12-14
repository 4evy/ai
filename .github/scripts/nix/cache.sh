#!/usr/bin/env bash
set -euo pipefail

work=$(mktemp -d "${RUNNER_TEMP:?}/release-cache.XXXXXXXX")
trap 'rm -rf -- "$work"' EXIT
out=$RUNNER_TEMP/release-cache
store="file://$work/cache?compression=zstd"
mkdir "$out" "$work/cache"

# Nix needs metadata for references when writing the cache; stock NARs stay upstream
nix path-info --recursive --stdin >"$work/closure"
test -s "$work/closure"
# shellcheck disable=SC2016
xargs -n 1 -P 16 bash -eu -c '
  name=${2##*/}
  info=${name%%-*}.narinfo
  if status=$(curl --silent --show-error --max-time 10 \
    --retry 2 --retry-all-errors --retry-max-time 20 \
    --output "$1/$info" --write-out "%{http_code}" \
    "https://cache.nixos.org/$info") && [[ $status == 200 ]]; then
    exit 0
  fi
  if [[ $status != 404 ]]; then
    printf "Upstream cache lookup failed for %s (HTTP %s); including local NAR\n" "$2" "$status" >&2
  fi
  rm -f -- "$1/$info"
  printf "%s\n" "$2"
' _ "$work/cache" <"$work/closure" >"$work/paths"
test -s "$work/paths"

nix copy --no-recursive --to "$store" --stdin <"$work/paths"
(
  umask 077
  nix key generate-secret --key-name "ai-${NIX_SYSTEM:?}-${GITHUB_SHA:?}" >"$work/key"
)
nix key convert-secret-to-public <"$work/key" >"$out/public-key"
nix store sign --store "$store" --key-file "$work/key" --stdin <"$work/paths"

# GitHub Releases serve a flat namespace; the Nix signature does not cover the URL
while IFS= read -r path; do
  name=${path##*/}
  info=${name%%-*}.narinfo
  sed 's|^URL: nar/|URL: |' "$work/cache/$info" >"$out/$info"
done <"$work/paths"
mv "$work"/cache/nar/* "$out/"
cp "$work/cache/nix-cache-info" "$out/"
nix store verify --store "file://$out" --no-contents --sigs-needed 1 \
  --option trusted-public-keys "$(<"$out/public-key")" --stdin <"$work/paths"
