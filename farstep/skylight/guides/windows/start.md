# Select and observe an app

For browsers, call {{guideTool}} with {{browserGuide}} to discover providers and
profiles instead of selecting a native app.

Start a fresh {{skylightTool}} runtime with this inventory call in `code`.
Skylight initializes `cua`:

``` js
var inventory = await cua.getState();
```

Read returned documentation and state first. Inventory may contain errors or
windowless apps; failure does not prove absence. Match the requested window by
app and title. Set `observedWindowId` to its ID:

``` js
var app = await cua.getApp({ windowId: observedWindowId });
```

Never assume the first window matches. `cua.listWindows()` includes windows
without app entries. Windows `getApp` cannot launch apps. For a windowless app,
call `cua.computer.launch_app({ app: observedAppId })` with its inventory ID,
refresh inventory, then select the window. Actions can change focus on the
shared interactive desktop.

Sky displays observations and screenshots automatically. Do not wrap them in
`nodeRepl.write` or `nodeRepl.emitImage`. Read "actions" before input; use
fresh targets and the selected app’s methods.

First use downloads the pinned ChatGPT computer-use runtime. Use an unlocked
interactive Windows x64 or Arm64 session. Linux and WSL processes use the Linux
backend.

Use `var` for reusable bindings and `const` inside loops. The REPL runs
JavaScript, not TypeScript.
