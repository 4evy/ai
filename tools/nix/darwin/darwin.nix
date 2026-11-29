{
  packagesFor,
  mkSettings,
  homeManager,
}:
{
  config,
  lib,
  pkgs,
  ...
}:
let
  cfg = config.programs.ai;
  hmLib = import (homeManager + "/modules/lib/stdlib-extended.nix") lib;
  user = config.system.primaryUser;
  homeDirectory = if user == null then "/var/empty" else config.users.users.${user}.home or null;
  activation = pkgs.callPackage ./activate/activate.nix {
    lib = hmLib;
    inherit (config.home) homeDirectory file activation;
  };
in
{
  imports = [
    (lib.modules.importApply ./borrow.nix {
      inherit
        packagesFor
        mkSettings
        homeManager
        hmLib
        ;
    })
  ];
  options = {
    programs.ai = {
      packages = lib.options.mkOption {
        type = lib.types.listOf lib.types.package;
        default = config.home.packages;
        defaultText = lib.options.literalExpression "Packages from the borrowed AI program modules";
        description = "AI packages installed system-wide";
      };
      user = {
        enable = lib.options.mkEnableOption ''
          native activation of AI files and settings for system.primaryUser
        '';
        activationPackage = lib.options.mkOption {
          type = lib.types.package;
          readOnly = true;
          internal = true;
          description = "Native activation script for borrowed AI modules";
        };
      };
    };
  };
  config = lib.modules.mkMerge [
    {
      home.homeDirectory = if homeDirectory == null then "/var/empty" else homeDirectory;
      environment.systemPackages = cfg.packages;
      programs.ai.user.activationPackage = activation;
    }
    (lib.modules.mkIf cfg.user.enable {
      system.requiresPrimaryUser = [ "programs.ai.user.enable" ];
      assertions = [
        {
          assertion = homeDirectory != null && homeDirectory != "/var/empty";
          message = "programs.ai.user.enable requires users.users.<primaryUser>.home";
        }
        {
          assertion = lib.lists.all (
            file:
            !file.enable
            || (
              !lib.strings.hasPrefix "/" file.target
              && lib.lists.all (
                component:
                !builtins.elem component [
                  ""
                  "."
                  ".."
                ]
              ) (lib.strings.splitString "/" file.target)
            )
          ) (builtins.attrValues config.home.file);
          message = "Borrowed AI modules must target files inside the primary user's home";
        }
      ];
      # Activate after account setup and before nix-darwin loads user agents
      system.activationScripts.users.text = lib.modules.mkAfter ''
        aiDryRunArgs=()
        aiParentArgs="$(ps -p "$PPID" -ww -o args= || true)"
        if [[ -v DRY_RUN || "$aiParentArgs" == *" --dry-run"* ]]; then
          aiDryRunArgs=(env DRY_RUN=1)
        fi
        launchctl asuser "$(id -u -- ${lib.strings.escapeShellArg user})" \
          sudo --user=${lib.strings.escapeShellArg user} --set-home -- \
          "''${aiDryRunArgs[@]}" ${lib.meta.getExe activation}
      '';
      launchd.user.envVariables = config.home.sessionVariables;
      launchd.user.agents = lib.attrsets.mapAttrs (_: agent: {
        serviceConfig = agent.config;
      }) (lib.attrsets.filterAttrs (_: agent: agent.enable) config.borrowedAiAgents);
      environment.extraInit = lib.modules.mkIf (config.home.sessionVariables != { }) ''
        if [ "$USER" = ${lib.strings.escapeShellArg user} ]; then
          ${lib.strings.concatMapAttrsStringSep "\n" (
            name: value: "export ${name}=${lib.strings.escapeShellArg value}"
          ) config.home.sessionVariables}
        fi
      '';
    })
  ];
}
