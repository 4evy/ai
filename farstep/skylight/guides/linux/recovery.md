# Observe before retrying

Interrupted input may have run. Inspect the error and observe before resending.
Failed helper calls release control; capture may request consent again. Partial
text receipts need not end the session.

JavaScript errors need no reset. To clear bindings and release input, call
{{skylightTool}} with {{resetRuntime}}, then initialize and recapture.

Cancellation, denial, revocation, or session/device loss ends access. Never
approve user portal dialogs or switch backends to bypass consent. Recapture
stale frames; reset before changing outputs.

For setup failures, inspect helper status, graphical user service,
`WAYLAND_DISPLAY`, `XDG_RUNTIME_DIR`, and session bus. Installation creates no
graphical session. Missing compositor or portal protocols limit capabilities.
Set `timeout_ms` only for known slow operations; it cannot extend helper or
backend deadlines.
