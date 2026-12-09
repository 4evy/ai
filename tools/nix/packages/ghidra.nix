{
  pkgs,
  home-manager,
  ghidra-nix,
  nixpkgs,
}:
let
  inherit (pkgs) lib;
  inherit (pkgs.stdenv.hostPlatform) isDarwin system;
  # Consume the upstream package selection without activating another user home
  profile = home-manager.lib.homeManagerConfiguration {
    inherit pkgs;
    modules = [
      ghidra-nix.homeManagerModules.default
      (
        { ghidraPkgs, ... }:
        {
          programs.ghidra.package =
            (import ghidra-nix { pkgs = ghidraPkgs; }).ghidra.overrideAttrs
              (previous: {
                postInstall = (previous.postInstall or "") + ''
                  # The client links its JARs into other store outputs. Check their
                  # installation paths before Gradle resolves those symlinks
                  script="$out/lib/ghidra/support/buildExtension.gradle"
                  substitute "$script" "$TMPDIR/buildExtension.gradle" \
                    --replace-fail 'fileAbsPath.startsWith(ghidraInstallDir)' \
                      'fileTreeElement.file.toPath().startsWith(ghidraInstallDir) || fileAbsPath.startsWith(ghidraInstallDir)'
                  mv -f "$TMPDIR/buildExtension.gradle" "$script"
                '';
              });
        }
      )
      {
        # Share the Darwin SDK; Linux uses the upstream build pin
        _module.args.ghidraPkgs = lib.mkIf isDarwin nixpkgs.legacyPackages.${system};
        home = {
          username = "ghidra";
          homeDirectory = "/var/empty";
          stateVersion = "26.05";
          enableNixpkgsReleaseCheck = false;
        };
        manual.manpages.enable = false;
        programs.ghidra.enable = true;
      }
    ];
  };
  inherit (profile.config) home;
  inherit (profile.config.programs.ghidra) ai;
in
pkgs.buildEnv {
  name = "ghidra-suite";
  paths = lib.remove home.sessionVariablesPackage home.packages;
  passthru = {
    inherit (ai.enabledServers.ghidra) command;
    inherit (ai.clients.omp) runtimeEnvironment;
    # Allow for the stdio handshake after the backend starts
    startupTimeout = ai.backend.startupTimeout + 30;
  };
  meta.mainProgram = "ghidra";
}
