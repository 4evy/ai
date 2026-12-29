{
  pkgs,
  home-manager,
  ghidra-nix,
  nixpkgs,
}:
let
  inherit (pkgs) lib;
  inherit (pkgs.stdenv.hostPlatform) isDarwin system;
  # Share the Darwin SDK; Linux uses the upstream build pin
  ghidraPkgs =
    if isDarwin then
      nixpkgs.legacyPackages.${system}
    else
      import ghidra-nix.inputs.nixpkgs {
        inherit system;
        config = { };
      };
  # Keep the distribution name that Binwalk's UEFI extractor installs
  fixedGhidraPkgs = ghidraPkgs.extend (
    _: prev: {
      uefi-firmware-parser = prev.python3Packages.toPythonApplication prev.python3Packages.uefi-firmware;
    }
  );
  # Consume the upstream package selection without activating another user home
  profile = home-manager.lib.homeManagerConfiguration {
    inherit pkgs;
    modules = [
      ghidra-nix.homeManagerModules.default
      (
        { config, ghidraPackages, ... }:
        let
          cfg = config.programs.ghidra;
          ghidra = cfg.basePackage;
          # Match the installed wheel's name while using the selected Ghidra modules
          reva =
            (ghidraPackages.ghidra-reva-mcp.override {
              inherit ghidra;
              jdk25 = ghidra.jdk;
              inherit (ghidra.pythonPackages) pyghidra;
              reva = cfg.ai.extensionPackages.reva;
              moduleRoot = (ghidra.withExtensions (_: cfg.package.selectedExtensions)).moduleRoot;
            }).overridePythonAttrs
              { pname = "reverse-engineering-assistant"; };
        in
        {
          programs.ghidra = {
            ai.servers.reva.command = lib.getExe reva;
            package = ghidraPackages.ghidra.overrideAttrs (previous: {
              postInstall = (previous.postInstall or "") + ''
                # Exclude release JARs by their client paths before resolving symlinks
                script="$out/lib/ghidra/support/buildExtension.gradle"
                substitute "$script" "$TMPDIR/buildExtension.gradle" \
                  --replace-fail 'fileAbsPath.startsWith(ghidraInstallDir)' \
                    'fileTreeElement.file.toPath().startsWith(ghidraInstallDir) || fileAbsPath.startsWith(ghidraInstallDir)'
                mv -f "$TMPDIR/buildExtension.gradle" "$script"
              '';
            });
          };
        }
      )
      {
        _module.args.ghidraPkgs = fixedGhidraPkgs;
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
