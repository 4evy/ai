{
  lib,
  stdenv,
  makeBinaryWrapper,
  pkg-config,
  clang,
  swift,
  swiftpm,
  apple-sdk,
  glib,
  dbus,
  libsysprof-capture,
  pcre2,
  libselinux,
  libsepol,
  util-linux,
  libunwind,
  elfutils,
  gst_all_1,
  pipewire,
  libxkbcommon,
  xkeyboard_config,
  wayland,
}:
let
  inherit (stdenv.hostPlatform) isLinux isDarwin;
  # Match the cached compiler used by nixpkgs' SwiftPM
  swiftCompiler = swift.override {
    enableRepl = false;
    enableSourceKitLSP = false;
  };
  pluginPath = lib.strings.makeSearchPath "lib/gstreamer-1.0" (
    lib.attrsets.attrValues {
      gstreamer = lib.attrsets.getLib gst_all_1.gstreamer;
      inherit (gst_all_1) gst-plugins-base gst-plugins-good;
      inherit pipewire;
    }
  );
in
{
  nativeBuildInputs = lib.attrsets.attrValues (
    {
      inherit pkg-config makeBinaryWrapper;
    }
    // lib.attrsets.optionalAttrs isDarwin {
      inherit clang swiftpm;
      swift = swiftCompiler;
    }
  );
  buildInputs = lib.attrsets.attrValues (
    lib.attrsets.optionalAttrs isLinux {
      inherit
        glib
        libsysprof-capture
        pcre2
        libselinux
        libsepol
        util-linux
        libunwind
        elfutils
        pipewire
        libxkbcommon
        wayland
        ;
      inherit (gst_all_1) gstreamer gst-plugins-base gst-plugins-good;
    }
  );
  env = lib.attrsets.optionalAttrs isDarwin {
    # Rust links both Swift back-deployment archives and SDK overlays
    NIX_LDFLAGS = lib.concatStringsSep " " [
      "-L${swiftCompiler}/lib"
      "-L${swiftCompiler}/lib/swift/macosx"
      "-L${apple-sdk.sdkroot}/usr/lib/swift"
    ];
  };
  postInstall = lib.strings.optionalString isLinux ''
    wrapProgram "$out/bin/farstep-desktop" \
      --set GST_PLUGIN_SYSTEM_PATH_1_0 "${pluginPath}" \
      --set GST_PLUGIN_SCANNER_1_0 "${lib.attrsets.getLib gst_all_1.gstreamer}/libexec/gstreamer-1.0/gst-plugin-scanner" \
      --set XKB_CONFIG_ROOT "${xkeyboard_config}/share/X11/xkb" \
      --set FARSTEP_WORKSPACE_DBUS_CONFIG "${dbus}/share/dbus-1/session.conf" \
      --prefix PATH : "${
        lib.strings.makeBinPath (lib.attrsets.attrValues { inherit dbus util-linux; })
      }" \
      --prefix LD_LIBRARY_PATH : "${
        lib.strings.makeLibraryPath (lib.attrsets.attrValues { inherit libxkbcommon wayland; })
      }"
  '';
}
