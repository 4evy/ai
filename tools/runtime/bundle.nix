{
  ai-javascript,
  ghidra-suite,
  buildEnv,
  callPackage,
}:
let
  launchers = callPackage ./runtime.nix { inherit ai-javascript ghidra-suite; };
in
buildEnv {
  name = launchers.name;
  paths = [
    launchers
    ghidra-suite
  ];
  inherit (launchers) meta;
}
