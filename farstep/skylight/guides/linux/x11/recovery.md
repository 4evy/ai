# Observe before retrying

Interrupted input may have run. Inspect the error and observe before resending.
Sky never falls back to desktop input or window activation. If the window closes
or changes identity, rediscover and reselect it.

JavaScript errors need no reset. To clear bindings, call {{skylightTool}} with
{{resetRuntime}}, then initialize and observe. Finish drags and held keys in
`finally` while their runtime exists.

Check `DISPLAY`, X11 authentication, and the graphical user’s session bus on
the target. Window text input also requires the AT-SPI bus and app tree;
screenshots and successful key requests prove neither. SSH access does not grant
display access. Wayland and Xwayland lack a full X11 desktop. Never switch
backends to bypass consent or revocation.

Set `timeout_ms` for known slow operations. It cannot extend native helper
deadlines. See "api" for the pinned reference.
