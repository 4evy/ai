#!/usr/bin/env bash
set -euo pipefail

# Refresh fixed-output hashes before using the candidate toolchain
if ! git diff --quiet HEAD -- tools/nix/javascript/runtime/runtime.nix; then
  nix run .#bun.updateScript -- --version=skip
fi
if ! git diff --quiet HEAD -- tools/nix/fmt/analyzer.nix; then
  nix run .#powershell-analyzer.updateScript -- --version=skip
fi

# Regenerate pins before realizing development inputs built from those pins
exec nix shell .#bun --command bash -ec '
  bun install --ignore-scripts
  exec bun tools/scripts/renovate/artifacts.ts
'
