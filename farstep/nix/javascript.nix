{
  lib,
  callPackage,
  runCommand,
  ai-shared,
}:
let
  metadata = lib.trivial.importJSON ../package.json;
  source = import ../../tools/nix/source/source.nix { inherit lib; };
  parts = {
    protocol = [ "protocol" ];
    transport = [ "transport" ];
    client = [ "client" ];
    remote = [ "remote" ];
    skylight = [ "skylight" ];
    integration = [
      "farstep.ts"
      "integration"
    ];
    packaging = [ "packaging" ];
    runtime = [
      "installation.ts"
      "runtime"
    ];
  };
  components = lib.mapAttrs (
    name: roots:
    (callPackage ../../tools/nix/javascript/modules.nix { }) {
      pname = "farstep-modules-${name}";
      inherit (metadata) version;
      projects = [ "farstep" ];
      paths = [
        ../package.json
        ../vite.config.ts
        ../tsconfig.json
        (lib.fileset.difference (lib.fileset.unions (map (root: ../. + "/${root}") roots)) (
          lib.fileset.unions [
            ../packaging/install
            ../packaging/swift
          ]
        ))
      ];
      moduleRoots = map (root: "farstep/${root}") roots;
    }
  ) parts;
  modules =
    runCommand "farstep-modules-${metadata.version}"
      {
        passthru = { inherit components; };
        inherit (components.protocol) meta;
      }
      ''
        mkdir -p "$out"
        for component in ${lib.escapeShellArgs (lib.attrValues components)}; do
          cp -R --no-preserve=mode "$component"/. "$out/"
        done
      '';
  skyTypes = source [ ../sky ];
  locked = callPackage ../../tools/nix/javascript/dependencies/locked.nix { };
  shareOmpNatives = callPackage ../../tools/nix/javascript/dependencies/share-omp-natives.nix { };
  dependencies = shareOmpNatives (locked ../dependencies);
in
runCommand "farstep-javascript-${metadata.version}"
  {
    passthru = { inherit modules skyTypes dependencies; };
    meta = {
      description = "Farstep JavaScript runtime and harness-independent APIs";
      license = lib.licenses.mit;
      platforms = modules.meta.platforms;
      sourceProvenance = [
        lib.sourceTypes.fromSource
        lib.sourceTypes.binaryNativeCode
      ];
    };
  }
  ''
    mkdir -p "$out"
    cp -R ${modules}/. "$out/"
    chmod -R u+w "$out"
    ln -s ${skyTypes}/farstep/sky "$out/farstep/sky"
    # Keep Farstep and its shared packages in one module-resolution tree
    cp -R ${ai-shared.modules}/. "$out/"
    bash ${../../tools/nix/javascript/dependencies/link.sh} ${dependencies} "$out/node_modules"
    mkdir -p "$out/node_modules/@ai" "$out/node_modules/@oai"
    for package in values runtime toolkit; do
      ln -s "../../packages/$package" "$out/node_modules/@ai/$package"
    done
    ln -s ../../farstep/sky "$out/node_modules/@oai/sky"
    ln -s ../farstep "$out/node_modules/farstep"
  ''
