{
  lib,
  bun,
  replaceVars,
  farstep-extensions,
  gjs,
  coreutils,
  sway-unwrapped,
  dbus,
  util-linux,
  zstd,
  desktop,
  ...
}:
{
  nativeBuildInputs = { };
  buildInputs = [ ];
  installScript = replaceVars ../packaging/install/linux.sh {
    BUN = lib.meta.getExe bun;
    DESKTOP = lib.meta.getExe' desktop "farstep-desktop";
    EXTENSIONS = farstep-extensions;
    GJS_BINARY = lib.meta.getExe gjs;
    GATEWAY_PATH = lib.strings.makeBinPath [ zstd ];
    DESKTOP_PATH = lib.strings.makeBinPath (
      lib.attrsets.attrValues {
        inherit
          gjs
          sway-unwrapped
          coreutils
          dbus
          util-linux
          ;
      }
    );
  };
  postFixup = "";
}
