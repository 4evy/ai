{
  lib,
  chatgpt,
  fetchurl,
  aiUpdateScript,
  bun,
  jq,
  curl,
  unzip,
  gnutar,
}:
let
  artifact =
    lib.lists.findFirst (artifact: artifact.platform == "darwin" && artifact.arch == "arm64")
      (throw "The ChatGPT macOS archive is missing")
      (lib.trivial.importJSON ../../../farstep/runtime/sky/runtime/pins.json).artifacts;
in
chatgpt.overrideAttrs (old: {
  version = lib.strings.removeSuffix ".zip" (
    lib.strings.removePrefix "https://persistent.oaistatic.com/codex-app-prod/ChatGPT-darwin-arm64-" artifact.url
  );
  src = fetchurl { inherit (artifact) url sha256; };
  passthru = old.passthru // {
    updateScript = aiUpdateScript {
      attrPath = "chatgpt";
      extraArgs = [
        "--system=aarch64-darwin"
        "--override-filename=farstep/runtime/sky/runtime/pins.json"
      ];
      runtimeInputs = [
        bun
        jq
        curl
        unzip
        gnutar
      ];
      beforeUpdate = builtins.readFile ../update/chatgpt.sh;
      afterUpdate = ''
        bun install --ignore-scripts
        bun tools/scripts/sky/update.ts
      '';
    };
  };
  meta = old.meta // {
    maintainers = [ lib.maintainers._4evy ];
    platforms = [ "aarch64-darwin" ];
    mainDarwinApp = "ChatGPT.app";
  };
})
