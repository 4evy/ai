{
  bun,
  fetchurl,
  lib,
  stdenvNoCC,
  aiUpdateScript,
  nix,
  jq,
}:
let
  hashes = {
    aarch64-darwin = "sha256-8ZTCyXwYzzseVbW+hrzG8x2PthThltomaYbfRAJ+bmc=";
    aarch64-linux = "sha256-JPAjC8twdHz0iSAZeiK6TgV9Z2NjgaOnZLanf3Bi8Vk=";
    x86_64-linux = "sha256-leV+7L4V1FcLA1O60Onu4zZWyKTlM67oZ3ga2+LacB0=";
  };
in
bun.overrideAttrs (
  finalAttrs: old: {
    version = "1.5.0";
    src = finalAttrs.passthru.sources.${stdenvNoCC.hostPlatform.system};
    passthru = old.passthru // {
      sources = lib.attrsets.mapAttrs (
        system: source:
        fetchurl {
          url = lib.strings.replaceString "bun-v${bun.version}" "bun-v${finalAttrs.version}" source.url;
          hash = hashes.${system};
        }
      ) (builtins.intersectAttrs hashes bun.sources);
      updateScript = aiUpdateScript {
        attrPath = "bun";
        extraArgs = [
          "--override-filename=tools/nix/javascript/runtime/runtime.nix"
        ]
        ++ lib.lists.concatMap (system: [ "--subpackage=sources.${system}" ]) (builtins.attrNames hashes);
        runtimeInputs = [
          nix
          jq
        ];
        afterUpdate = ''
          version=$(nix eval --raw .#bun.version)
          for manifest in package.json farstep/package.json farstep/dependencies/package.json; do
            temporary=$(mktemp "$manifest.XXXXXX")
            jq --arg version "bun@$version" '.packageManager = $version' "$manifest" > "$temporary"
            mv "$temporary" "$manifest"
          done
        '';
      };
    };
    meta = old.meta // {
      description = "JavaScript and TypeScript runtime, bundler, and package manager";
      maintainers = [ lib.maintainers._4evy ];
      platforms = builtins.attrNames finalAttrs.passthru.sources;
    };
  }
)
