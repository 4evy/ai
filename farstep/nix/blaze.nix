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
  version = "0.20261203.1";
  releases = {
    aarch64-darwin = {
      target = "aarch64-apple-darwin";
      hash = "sha256:411745821a802ffecf76cb6803395199a07c8e457a41119f71f2903427e00492";
    };
    aarch64-linux = {
      target = "aarch64-unknown-linux-gnu";
      hash = "sha256:997fd38cd2fc1ddbd280fe118a5c873a12f277d9fd7b312ab14bc06b6af04d2a";
    };
  };
  release = releases.${system};
  blaze = stdenvNoCC.mkDerivation {
    pname = "rust-blaze";
    inherit version;
    # The release archive includes the content-addressed toolchain shelf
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
        shelf="$HOME/.blaze/toolchain"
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
