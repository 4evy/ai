{ config, ... }:
let
  inherit (config.flake.lib) modulesFor packagesFor;
in
{
  flake = {
    modules = modulesFor (pkgs: pkgs.aiTools or (packagesFor pkgs));

    homeModules.default = config.flake.modules.homeManager.default;
    homeManagerModules.default = config.flake.homeModules.default;
    nixosModules.default = config.flake.modules.nixos.default;
    darwinModules.default = config.flake.modules.darwin.default;
  };
}
