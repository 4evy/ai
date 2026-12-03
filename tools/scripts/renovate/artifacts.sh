#!/usr/bin/env bash
set -euo pipefail

# Refresh fixed-output hashes before evaluating the updated development shell
if ! git diff --quiet HEAD -- tools/nix/javascript/runtime/runtime.nix; then
  nix run .#bun.updateScript -- --version=skip
fi
if ! git diff --quiet HEAD -- tools/nix/fmt/analyzer.nix; then
  nix run .#powershell-analyzer.updateScript -- --version=skip
fi

# Renovate strips Nix shell variables such as PKG_CONFIG_PATH from child tasks
exec nix develop --command bash -ec '
  bun install --ignore-scripts
  exec bun tools/scripts/renovate/artifacts.ts
'
