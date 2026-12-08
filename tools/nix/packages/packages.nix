{
  bun2nix,
  crane,
  ghidra-nix,
  home-manager,
  nixpkgs,
  rustFor,
}:
pkgs:
let
  shareOmpNatives = pkgs.callPackage ../javascript/dependencies/share-omp-natives.nix { };
  bunTools = bun2nix.packages.${pkgs.stdenv.hostPlatform.system}.default.overrideAttrs (old: {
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
  });
  scope = pkgs.lib.makeScope pkgs.newScope (
    self:
    {
      craneLib = (crane.mkLib pkgs).overrideToolchain (p: (rustFor p).minimal);
      farstep-cargo = self.callPackage ../../../farstep/nix/native/cargo.nix { };
      aiUpdateScript = self.callPackage ../update/update.nix { };
      bun = self.callPackage ../javascript/runtime/runtime.nix {
        inherit (pkgs) bun;
      };
      bun2nix = bunTools;
      ai-javascript-dependencies = shareOmpNatives (
        self.callPackage ../javascript/dependencies/dependencies.nix { }
      );
      ai-module-compiler-dependencies =
        (self.callPackage ../javascript/dependencies/locked.nix { })
          ../javascript/compiler;
      ai-shared = self.callPackage ../javascript/shared.nix { };
      ai-javascript = self.callPackage ../javascript/javascript.nix { };
      farstep-desktop = self.callPackage ../../../farstep/nix/native/native.nix { };
      farstep-service = self.callPackage ../../../farstep/nix/service.nix { };
      farstep-javascript = self.callPackage ../../../farstep/nix/javascript.nix { };
      farstep-modules = self.farstep-javascript.modules;
      ai-app-modules = self.ai-javascript.modules;
      ghidra-suite = import ./ghidra.nix {
        inherit
          pkgs
          ghidra-nix
          home-manager
          nixpkgs
          ;
      };
      ai-tools = self.callPackage ../../runtime/bundle.nix { };
      farstep = self.callPackage ../../../farstep {
        farstep-sky = self.farstep-sky or null;
      };
      powershell-analyzer = self.callPackage ../fmt/analyzer.nix { };
    }
    // pkgs.lib.attrsets.optionalAttrs pkgs.stdenv.hostPlatform.isLinux {
      farstep-extensions = self.callPackage ../../../farstep/nix/extensions.nix { };
      farstep-kde-bridge = self.callPackage ../../../farstep/nix/bridge.nix { };
    }
    //
      pkgs.lib.attrsets.optionalAttrs
        (builtins.elem pkgs.stdenv.hostPlatform.system [
          "x86_64-linux"
          "aarch64-darwin"
        ])
        {
          farstep-sky = self.callPackage ../../../farstep/nix/sky.nix { chatgpt = pkgs.chatgpt; };
        }
    // pkgs.lib.attrsets.optionalAttrs (pkgs.lib.meta.availableOn pkgs.stdenv.hostPlatform chatgpt) {
      inherit chatgpt;
    }
  );
  chatgpt = pkgs.callPackage ./chatgpt.nix {
    inherit (pkgs) chatgpt;
    inherit (scope) aiUpdateScript bun;
  };
in
# Keep the public package set limited to derivations, without scope helpers
removeAttrs (scope.packages scope) [
  "aiUpdateScript"
  "ai-module-compiler-dependencies"
  "craneLib"
  "farstep-cargo"
]
