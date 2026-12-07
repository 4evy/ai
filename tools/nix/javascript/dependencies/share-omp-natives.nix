{ stdenv }:
dependencies:
if stdenv.hostPlatform.system != "aarch64-darwin" then
  dependencies
else
  dependencies.overrideAttrs (old: {
    postInstall = (old.postInstall or "") + ''
      nativeName=@oh-my-pi/pi-natives-darwin-arm64
      for output in $(getAllOutputNames); do
        package="''${!output}/node_modules/$nativeName"
        version=$(bun -p 'require(process.argv[1]).version' "$package/package.json")
        # Resolve the file, not its parent in the symlink-joined Bun cache
        manifest=$(realpath -e "$bunDeps/share/bun-packages/$nativeName@$version/package.json")
        rm -r "$package"
        ln -s "$(dirname "$manifest")" "$package"
      done
    '';
  })
