# Display X11 window state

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

Use window-relative coordinates. Recapture after window or content changes.
Linux identifies the tree source: AT-SPI or observation-only X11 fallback. Never
infer actionable fallback indices. `emitImage` detects the format; never print
base64 or relabel bytes.
