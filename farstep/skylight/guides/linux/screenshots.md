# Display the selected monitor

Initialize `sky` with "start". `get_screenshot` returns `filepath`, `data_url`
, and decoded bytes per image. Display bytes in order; `emitImage` detects the
format:

``` js
var shots = await sky.get_screenshot();
for (const shot of shots) await nodeRepl.emitImage(shot.bytes);
```

Never print base64. Input requires the latest frame and current geometry.
Capture alone does not establish pointer mapping; never guess coordinates. See
"start" for output binding. Closing the runtime removes temporary screenshots.
Recapture after reset or session changes before acting or reusing paths.
