# Display app state and a screenshot

Select the app with "start", then capture:

``` js
await app.getAXStateAndScreenshot();
```

Output displays automatically. For selective display:

``` js
var state = await app.getAXStateAndScreenshot({ emit: false });
await nodeRepl.write(state.state);
if (state.screenshot) await nodeRepl.emitImage(state.screenshot);
```

If the tree shows only menus or window controls, inspect the screenshot. An
unchanged tree can hide visible changes; do not poll an uninformative tree.

Without a screenshot, use supported tree indices or recapture before coordinate
input. After screenshot-only reads, request a full tree with
`disableDiffing: true` before using indices.

Use window-relative coordinates. `emitImage` detects the format; never print
base64 or relabel bytes.
