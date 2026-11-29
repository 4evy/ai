# Observe after uncertain input

Interrupted input may have run. Inspect fresh state before resuming; never
replay automatically.

For errors naming `get_app_state` or `tool_search`, call
`await app.getAXState()` or `await app.getAXStateAndScreenshot()`. Use new
indices, not rejected ones. If observation cannot restore inactive Computer Use,
reacquire the intended app with `cua.getApp(...)` and inspect before input.

If name lookup fails, find the bundle ID with `cua.listApps()`. For ambiguous
IDs, specify the full `.app` path. Inventory alone does not prove a Java or
Wine-hosted window is selectable.

Stop on user intervention. Locked screens and pending permissions require user
attention. Resolve permission or version failures before continuing.

JavaScript errors need no reset. If a timeout reset the kernel, reacquire and
observe the app. Call {{skylightTool}} with {{resetRuntime}} only to clear
bindings explicitly. Session switches, branches, trees, and shutdown discard the
runtime. After compaction, `await cua.rewriteDocumentation()` refreshes docs
without clearing bindings, though the generated interface omits it. Increase
`timeout_ms` only for known slow operations, never to infer whether input ran.
