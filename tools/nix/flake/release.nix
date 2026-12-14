{ source, cache }:
let
  packages = builtins.mapAttrs (_: pkgs: {
    inherit (pkgs)
      ai-tools
      bun
      farstep-desktop
      farstep-service
      ghidra-suite
      ;
    default = pkgs.ai-tools;
    farstep = pkgs.farstep-without-sky;
  }) source.packages;
  pinnedModules = source.lib.modulesFor (
    pkgs:
    let
      pinned = packages.${pkgs.stdenv.hostPlatform.system};
    in
    (pkgs.aiTools or (source.lib.packagesFor pkgs))
    // {
      inherit (pinned)
        ai-tools
        bun
        farstep
        ghidra-suite
        ;
    }
  );
  withCache = module: {
    imports = [ module ];
    nix.settings = {
      extra-substituters = [ cache.url ];
      extra-trusted-public-keys = cache.keys;
    };
  };
  modules = pinnedModules // {
    nixos.default = withCache pinnedModules.nixos.default;
    darwin.default = withCache pinnedModules.darwin.default;
  };
in
{
  inherit packages modules;
  lib = source.lib // {
    binaryCache = cache;
  };
  apps = builtins.mapAttrs (
    _: pkgs:
    builtins.mapAttrs (_: package: {
      type = "app";
      program = "${package}/bin/${package.meta.mainProgram}";
    }) (source.inputs.nixpkgs.lib.filterAttrs (_: package: package.meta ? mainProgram) pkgs)
  ) packages;
  homeModules = modules.homeManager;
  homeManagerModules = modules.homeManager;
  nixosModules = modules.nixos;
  darwinModules = modules.darwin;
}
