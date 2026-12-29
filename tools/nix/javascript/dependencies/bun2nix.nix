{
  bun2nix,
  pkgs,
}:
let
  inherit (pkgs.stdenv.hostPlatform) system;
  # Use Zig's published binary for Bun2nix until Nixpkgs' Darwin bootstrap is fixed
  zigOverlay = _: prev: {
    zig_0_15 = prev.stdenvNoCC.mkDerivation (finalAttrs: {
      inherit (prev.zig_0_15)
        env
        propagatedNativeBuildInputs
        setupHook
        meta
        ;
      pname = "zig";
      version = "0.15.2";
      src = prev.fetchurl {
        url = "https://ziglang.org/download/${finalAttrs.version}/zig-aarch64-macos-${finalAttrs.version}.tar.xz";
        hash = "sha256-PMK6s2fhhc37J1AcSzCxsGU8KNn3PfjckUiOZuzl+ms=";
      };
      dontConfigure = true;
      dontBuild = true;
      dontStrip = true;
      installPhase = ''
        runHook preInstall
        install -Dm755 zig "$out/bin/zig"
        mkdir -p "$out/lib"
        cp -R lib "$out/lib/zig"
        runHook postInstall
      '';
      passthru.hook = finalAttrs.finalPackage;
    });
  };
  darwinBun2nix =
    let
      inherit (bun2nix.inputs) nixpkgs;
      inputs = bun2nix.inputs // {
        self = bun2nix // {
          inherit inputs outputs;
          inherit (outputs) packages;
        };
        nixpkgs = nixpkgs // {
          legacyPackages = nixpkgs.legacyPackages // {
            ${system} = nixpkgs.legacyPackages.${system}.extend zigOverlay;
          };
        };
      };
      outputs = (import (bun2nix + "/flake.nix")).outputs inputs;
    in
    outputs.packages.${system}.default;
  upstream = if system == "aarch64-darwin" then darwinBun2nix else bun2nix.packages.${system}.default;
in
upstream.overrideAttrs (old: {
  # Bun 1.4 keeps the package records compatible but advances the lock version
  postPatch = (old.postPatch or "") + ''
    substituteInPlace src/lib.rs \
      --replace-fail 'if lockfile.lockfile_version != 1 {' \
      'if !(1..=2).contains(&lockfile.lockfile_version) {'
  '';
  meta = old.meta // {
    description = "Converter from Bun lockfiles to Nix expressions";
    maintainers = [ pkgs.lib.maintainers._4evy ];
  };
})
