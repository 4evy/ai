{ pkgs }:
let
  inherit (pkgs)
    lib
    stdenvNoCC
    fetchurl
    autoPatchelfHook
    stdenv
    coreutils
    mkShell
    ;
  inherit (stdenv.hostPlatform) system isLinux;
  version = "0.20261127.0";
  releases = {
    aarch64-darwin = {
      target = "aarch64-apple-darwin";
      hash = "sha256:6609cacfd2256545e37f6850aaf4c39a8fe38616641c3cc450f6ad3776ada62e";
    };
    aarch64-linux = {
      target = "aarch64-unknown-linux-gnu";
      hash = "sha256:0596aa141016ef068ae3cf9191881f9661d6a824cbc561267df4eb54a401fbc9";
    };
  };
  release = releases.${system};
  blaze = stdenvNoCC.mkDerivation {
    pname = "rust-blaze";
    inherit version;
    # This v2 release ships the shelf; the upstream flake's build script is missing
    src = fetchurl {
      url = "https://github.com/indexable-inc/blaze/releases/download/v${version}/blaze-v${version}-${release.target}.tar.xz";
      inherit (release) hash;
    };
    nativeBuildInputs = lib.optional isLinux autoPatchelfHook;
    buildInputs = lib.optional isLinux stdenv.cc.cc.lib;
    strictDeps = true;
    dontConfigure = true;
    dontBuild = true;
    dontStrip = true;
    installPhase = ''
      runHook preInstall
      install -Dm755 -t "$out/bin" blaze blaze-launcher blaze-fact-shim
      mkdir -p "$out/share/blaze"
      cp -r toolchain "$out/share/blaze/"
      runHook postInstall
    '';
    meta = {
      description = "Incremental Rust compiler for the Farstep edit loop";
      mainProgram = "blaze";
      license = with lib.licenses; [
        mit
        asl20
      ];
      platforms = builtins.attrNames releases;
      sourceProvenance = [ lib.sourceTypes.binaryNativeCode ];
    };
  };
in
lib.optionalAttrs (releases ? ${system}) {
  blaze = mkShell {
    packages = [ blaze ];
    shellHook = ''
      (
        # Publish complete records without replacing the user's existing shelf
        shelf="$HOME/.blaze/v2/toolchain"
        mkdir -p "$shelf" || exit 1
        pending=
        trap 'if [[ -n "$pending" ]]; then rm -f -- "$pending"; fi' EXIT
        for record in ${blaze}/share/blaze/toolchain/*; do
          destination="$shelf/''${record##*/}"
          [[ -e "$destination" ]] && continue
          pending=$(mktemp "$shelf/.nix-blaze.XXXXXXXX") || exit 1
          ${coreutils}/bin/cp --reflink=auto "$record" "$pending" || exit 1
          ${coreutils}/bin/mv -T --update=none "$pending" "$destination" || exit 1
          rm -f -- "$pending"
          pending=
        done
      ) || exit 1
    '';
  };
}
