{
  packagesFor,
  mkSettings,
  homeManager,
  hmLib,
}:
{ lib, ... }:
let
  # Preserve conditions and priorities while translating the launchd namespace
  mapDefinitions =
    transform: definitions:
    if
      builtins.elem (definitions._type or "") [
        "if"
        "override"
        "order"
      ]
    then
      definitions // { content = mapDefinitions transform definitions.content; }
    else if (definitions._type or "") == "merge" then
      definitions // { contents = map (mapDefinitions transform) definitions.contents; }
    else
      transform definitions;
  routeConfig = mapDefinitions (
    definitions:
    lib.modules.mkMerge [
      (removeAttrs definitions [
        "systemd"
        "launchd"
      ])
      (lib.attrsets.optionalAttrs (definitions ? launchd) (
        mapDefinitions (launchd: {
          launchd = removeAttrs launchd [ "agents" ];
          borrowedAiAgents = launchd.agents or { };
        }) definitions.launchd
      ))
    ]
  );
  # Keep the upstream library local to borrowed modules, including their imports
  borrow =
    module:
    let
      fromPath = builtins.isPath module || builtins.isString module;
      loaded = if fromPath then import module else module;
      adapt =
        value:
        value
        // {
          _file = value._file or (if fromPath then toString module else "borrowed AI module");
          imports = map borrow (value.imports or [ ]);
          config = routeConfig (value.config or { });
        }
        # Preserve path identity for deduplication and disabledModules
        // lib.attrsets.optionalAttrs fromPath { key = value.key or (toString module); };
    in
    if lib.trivial.isFunction loaded then
      lib.trivial.setFunctionArgs (args: adapt (loaded (args // { lib = hmLib; }))) (
        lib.trivial.functionArgs loaded
      )
    else
      adapt loaded;
in
{
  imports = [
    (lib.modules.importApply ./compat.nix { inherit homeManager hmLib; })
    (borrow (
      lib.modules.importApply ../home/home.nix {
        inherit packagesFor mkSettings;
      }
    ))
  ]
  ++ map (name: borrow (homeManager + "/modules/programs/${name}")) [
    "codex"
    "claude-code"
    "opencode.nix"
    "mcp.nix"
  ];

  options.borrowedAiAgents = lib.options.mkOption {
    internal = true;
    default = { };
    type = lib.types.attrsOf (
      lib.types.submodule {
        options = {
          enable = lib.options.mkOption {
            type = lib.types.bool;
            default = true;
          };
          config = lib.options.mkOption { type = lib.types.attrsOf lib.types.anything; };
        };
      }
    );
  };
}
