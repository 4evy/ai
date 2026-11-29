# Select and observe an app

For browsers, call {{guideTool}} with {{browserGuide}} to discover providers and
profiles instead of selecting a native app.

Start a fresh {{skylightTool}} runtime with one `code` entry point. Skylight
initializes `cua`. Select the requested app by name, bundle ID, or full path,
for example:

``` js
var app = await cua.getApp("com.apple.calculator");
```

For an unknown target, start with inventory instead:

``` js
var inventory = await cua.getState();
```

Read returned state and documentation before continuing. Inventory can contain
errors or windowless apps; failure does not prove absence. Inspect missing or
ambiguous matches. For duplicate IDs, specify the intended `.app` path. A bare
executable may not be selectable. Verify the app and window: name lookup may
select an installed copy over a development build.

`getApp` launches in the background if necessary. Actions can change focus; apps
share the current Space.

Observations display automatically, including images from
`getAXStateAndScreenshot`. Do not wrap them in `nodeRepl.write` or
`nodeRepl.emitImage`. Read "actions" before input. Use fresh targets and the
selected app’s methods.

Use `var` for reusable bindings and `const` inside loops. The REPL runs
JavaScript, not TypeScript.
