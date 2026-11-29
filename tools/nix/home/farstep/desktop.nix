{
  config,
  lib,
  pkgs,
  ...
}:
let
  cfg = config.programs.ai.farstep;
in
{
  config = lib.modules.mkIf (cfg.enable && cfg.desktop.enable) {
    home.activation.farstepDesktopIdentity =
      lib.hm.dag.entryBetween
        [
          "reloadSystemd"
          "setupLaunchAgents"
        ]
        [ "writeBoundary" ]
        ''
          run ${lib.meta.getExe' pkgs.coreutils "env"} -- ${
            lib.strings.escapeShellArgs (
              lib.attrsets.mapAttrsToList (name: value: "${name}=${value}") cfg.desktop.environment
            )
          } ${lib.meta.getExe cfg.package} desktop init
        '';
    systemd.user.services.farstep-desktop = lib.modules.mkIf pkgs.stdenv.hostPlatform.isLinux {
      Unit = {
        Description = "Farstep desktop service";
        After = [ "graphical-session.target" ];
        PartOf = [ "graphical-session.target" ];
      };
      Service = {
        ExecStart = "${lib.meta.getExe' cfg.package "farstep-desktop"} daemon";
        Environment = lib.attrsets.mapAttrsToList (
          name: value: lib.strings.replaceStrings [ "%" ] [ "%%" ] (builtins.toJSON "${name}=${value}")
        ) cfg.desktop.environment;
        UMask = "0077";
        Restart = "on-failure";
        RestartSec = 2;
      };
      Install.WantedBy = [ "graphical-session.target" ];
    };
    launchd.agents.farstep-desktop = lib.modules.mkIf pkgs.stdenv.hostPlatform.isDarwin {
      enable = true;
      config = {
        ProgramArguments = [
          "${cfg.package}/share/Farstep.app/Contents/MacOS/Farstep"
          "daemon"
        ];
        EnvironmentVariables = cfg.desktop.environment // {
          FARSTEP_PACKAGE_PATH = "${cfg.package}";
        };
        RunAtLoad = true;
        KeepAlive = true;
        Umask = 63;
      };
    };
  };
}
