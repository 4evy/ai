#!/usr/bin/env bash
set -euo pipefail

export GH_REPO=${GITHUB_REPOSITORY:?}
sha=${GITHUB_SHA:?}
assert_head() {
  local head
  head=$(gh api "repos/$GH_REPO/git/ref/heads/master" --jq .object.sha)
  if [[ $head != "$sha" ]]; then
    echo "Skipping $sha; master has moved to $head"
    exit 0
  fi
}

assert_head
date=$(gh api "repos/$GH_REPO/commits/$sha" --jq '.commit.committer.date[:10]')
tag=$date-${sha:0:4}
ref=$(gh api "repos/$GH_REPO/git/matching-refs/tags/$tag" |
  jq -r --arg ref "refs/tags/$tag" '.[] | select(.ref == $ref) | .object.sha')
if [[ -n $ref && $ref != "$sha" ]]; then
  echo "Tag $tag already points to $ref, not $sha" >&2
  exit 1
fi

if release=$(gh release view "$tag" --json isDraft,author,targetCommitish); then
  if [[ $ref == "$sha" ]] && jq -e '.isDraft | not' <<<"$release" >/dev/null; then
    echo "$tag is already published"
    exit 0
  fi
  # Only discard our own incomplete upload when retrying the same commit
  jq -e --arg sha "$sha" \
    '.isDraft and .author.login == "github-actions[bot]" and .targetCommitish == $sha' \
    <<<"$release" >/dev/null
  gh release delete "$tag" --yes
fi

work=$(mktemp -d "${RUNNER_TEMP:?}/publish-release.XXXXXXXX")
trap 'rm -rf -- "$work"' EXIT
assets=$work/assets
flake=$work/flake
mkdir "$assets" "$flake"
keys=()
for system in x86_64-linux aarch64-linux aarch64-darwin; do
  cache=$RUNNER_TEMP/release-caches/release-cache-$system
  keys+=("$(<"$cache/public-key")")
  # System-independent store paths may be present in more than one artifact
  ln -f "$cache"/nix-cache-info "$cache"/*.narinfo "$cache"/*.nar.zst "$assets/"
done

url=https://github.com/$GH_REPO/releases/download/$tag
jq -n --arg url "$url" '$ARGS.positional | {url: $url, keys: .}' --args "${keys[@]}" \
  >"$flake/cache.json"
cat >"$flake/flake.nix" <<EOF
{
  description = "Prebuilt AI tools ($tag)";
  inputs.source.url = "github:$GH_REPO/$sha";
  nixConfig = {
    extra-substituters = "$url";
    extra-trusted-public-keys = "${keys[*]}";
  };
  outputs = { source, ... }: import (source + "/tools/nix/flake/release.nix") {
    inherit source;
    cache = builtins.fromJSON (builtins.readFile ./cache.json);
  };
}
EOF
nix --option accept-flake-config false flake lock "path:$flake"
tar -czf "$assets/ai-prebuilt.tar.gz" -C "$flake" flake.nix flake.lock cache.json
ln "$flake/cache.json" "$assets/"

# Keep the release private until all platforms are uploaded and HEAD still matches
assert_head
gh release create "$tag" --draft --target "$sha" --title "$tag" \
  --notes "Signed Nix packages for x86_64-linux, aarch64-linux, and aarch64-darwin. Install with \`nix profile add tarball+$url/ai-prebuilt.tar.gz#ai-tools --accept-flake-config\`."
gh release upload "$tag" "$assets"/*
assert_head
gh release edit "$tag" --draft=false --latest
