# Select and observe an X11 app

X11 requires `DISPLAY` and its authentication on the selected process. With
`XDG_SESSION_TYPE=x11`, or `DISPLAY` without Wayland, Skylight uses bundled
CUA/Sky directly. Wayland uses Farstep’s monitor bridge; Xwayland cannot expose
the full desktop.

For browsers, call {{guideTool}} with {{browserGuide}} rather than selecting a
native app. Browser providers are independent of either desktop backend.

Start a fresh {{skylightTool}} runtime with this inventory call in `code`.
Skylight initializes `cua`:

``` js
var inventory = await cua.getState();
```

Read the returned documentation and state. Match the requested open window by
app and title, then set `observedWindowId` to its ID:

``` js
var app = await cua.getApp({ windowId: observedWindowId });
```

Never assume the first window matches. `cua.listWindows()` includes windows
without app entries. Selection does not launch apps. For a windowless app, call
`cua.computer.launch_app({ app: observedAppId })` with its inventory ID, refresh
inventory, then select the window. Input targets that window without activation
or pointer movement, but apps can open or activate windows.

Observations display automatically; do not wrap them in `nodeRepl.write` or
`nodeRepl.emitImage`. Read "actions" before input. Use `var` for reusable
bindings and `const` inside loops. The REPL runs JavaScript, not TypeScript.
