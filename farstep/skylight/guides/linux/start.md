# Capture the selected Wayland monitor

For browsers, call {{guideTool}} with {{browserGuide}}. CUA initializes
independently of monitor consent.

The Wayland bridge captures monitors, not app windows or accessibility trees.
Capture and input require Farstep running as the graphical user, an active
Wayland session, its session bus, and `XDG_RUNTIME_DIR`. In {{skylightTool}}’s
`code` parameter:

``` js
var sky = (await import("@oai/sky")).sky;
var shots = await sky.get_screenshot();
for (const shot of shots) await nodeRepl.emitImage(shot.bytes);
```

Initialize once per runtime. Use `var` for reusable bindings and `const` inside
loops. The REPL runs JavaScript, not TypeScript.

At first capture, the user selects a source and grants consent. Imports, guides,
and restore tokens grant no access.

Inspect helper capabilities for this desktop. If direct input requires output
binding, initialize with the user’s output name:

``` js
var sky = (await import("@oai/sky")).sky;
var shots = await sky.get_screenshot({ outputName: userSelectedOutputName });
for (const shot of shots) await nodeRepl.emitImage(shot.bytes);
```

Set `userSelectedOutputName` to that exact name, never the first discovered
output. The user must choose the same portal monitor. Captures reuse the initial
`outputName`; reset before adding or changing it. Read "actions" before input.

Managed launches may use another workspace without changing the captured
monitor. Display initial state and recapture after each action.
