{
  lib,
  bun,
  fetchpatch2,
  replaceVars,
  farstep-extensions,
  farstep-kde-bridge,
  kdePackages,
  gjs,
  coreutils,
  niri,
  hyprland,
  grim,
  sway-unwrapped,
  dbus,
  util-linux,
  zstd,
  desktop,
  ...
}:
let
  # Sway 1.12 predates libinput 1.32's circular scroll method
  sway = sway-unwrapped.overrideAttrs (old: {
    patches =
      old.patches
      ++ lib.optional (old.version == "1.12") (fetchpatch2 {
        url = "https://github.com/swaywm/sway/commit/1652c54b73f67df17b7b4ab0b0f7048204aa8104.patch";
        hash = "sha256-0H194yTiqRhJVRRAlD/SxgvVq0Bl46h+vYGb45PYv2U=";
      });
  });
in
{
  nativeBuildInputs = { };
  buildInputs = [ ];
  installScript = replaceVars ../packaging/install/linux.sh {
    BUN = lib.meta.getExe bun;
    DESKTOP = lib.meta.getExe' desktop "farstep-desktop";
    EXTENSIONS = farstep-extensions;
    KDE_BRIDGE = farstep-kde-bridge;
    SWAY = lib.meta.getExe' sway "sway";
    GRIM = lib.meta.getExe grim;
    GJS_BINARY = lib.meta.getExe gjs;
    # Replaced in the installed service template
    GJS = null;
    GATEWAY_PATH = lib.strings.makeBinPath (
      lib.attrsets.attrValues {
        inherit zstd gjs sway;
        inherit (kdePackages) kconfig;
      }
    );
    DESKTOP_PATH = lib.strings.makeBinPath (
      lib.attrsets.attrValues {
        inherit
          gjs
          sway
          niri
          hyprland
          coreutils
          dbus
          util-linux
          ;
      }
    );
  };
  postFixup = "";
}
