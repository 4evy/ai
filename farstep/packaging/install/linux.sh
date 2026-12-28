makeWrapper @BUN@ "$out/bin/farstep" \
  --set FARSTEP_PACKAGE_PATH "$out" \
  --prefix PATH : "@GATEWAY_PATH@" \
  --add-flags "$target/runtime/main.js"
makeWrapper @DESKTOP@ "$out/bin/farstep-desktop" \
  --set FARSTEP_PACKAGE_PATH "$out" \
  --prefix PATH : '@DESKTOP_PATH@'
cp manifest.json native/desktop/platform/linux/*.in "$out/share/farstep/"
cp -R @EXTENSIONS@/. "$out/share/farstep/"
chmod -R u+w "$out/share/farstep"
substituteInPlace "$out/share/farstep/native/workspaces.conf" \
  --replace-fail 'exec_always --no-startup-id gjs' 'exec_always --no-startup-id @GJS_BINARY@'
