{
  inputs,
  lib,
  withSystem,
  ...
}:
let
  mkSettings = args: import ../../../config/settings/settings.nix ({ inherit lib; } // args);
  rustVersion = (lib.importTOML ../../../Cargo.toml).workspace.package.rust-version;
  rustFor = pkgs: (pkgs.extend inputs.rust-overlay.overlays.default).rust-bin.stable.${rustVersion};
in
{
  flake.lib = {
    inherit mkSettings rustFor;
    modulesFor = packagesFor: {
      homeManager.default = lib.modules.importApply ../home/home.nix {
        inherit packagesFor mkSettings;
      };
      nixos.default = lib.modules.importApply ../system/system.nix {
        inherit packagesFor;
      };
      darwin.default = lib.modules.importApply ../darwin/darwin.nix {
        inherit packagesFor mkSettings;
        homeManager = inputs.home-manager;
      };
    };
    packagesFor = import ../packages/packages.nix {
      inherit (inputs)
        bun2nix
        crane
        ghidra-nix
        home-manager
        nixpkgs
        ;
      inherit rustFor;
    };
    mkConfigs =
      {
        system,
        host ? { },
        overrides ? { },
      }:
      withSystem system (
        { pkgs, config, ... }:
        pkgs.callPackage ../../../config/settings/generate/generate.nix {
          configs = mkSettings {
            inherit host overrides;
            ghidra = config.packages.ghidra-suite;
          };
        }
      );
  };
}
