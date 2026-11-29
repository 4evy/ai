# Act on fresh X11 window state

Select the app with "start" and read its documentation. AT-SPI, Linux’s
accessibility service, supports only listed actions. Pass exact Secondary
Actions names to `app.performSecondaryAction(index, action)`. The X11 fallback
tree is observation-only; use fresh window-relative screenshot coordinates
instead.

Linux always returns full trees, never diffs. The tree renderer omits metadata.
Raw `cua.computer.get_window_state()` results include `observation` with
`kind: "full"`, unique `snapshotId`, and `baseline: null` for that window and
query. Never reuse earlier indices.

Choose a fresh AT-SPI element:

``` js
await app.click(observedElementIndex);
await app.getAXStateAndScreenshot();
```

Refresh indices after actions. Elements support one left or right click; use
coordinates for other options.

Linux lacks `setValue` and `selectText`. Window-targeted `typeText` and `paste`
require AT-SPI; fallback trees cannot enter text. Verify field focus and
Control+A behavior before replacing text:

``` js
await app.pressKey("Control_L+a");
await app.typeText("replacement text");
await app.getAXStateAndScreenshot();
```

Supply the intended text. For an empty replacement, delete the selection with
BackSpace. In terminals, Control+A may not select text. Newlines may submit
commands or forms. `app.paste` supports plain text only. Sky’s native text entry
uses the shared clipboard.

To scroll, choose a fresh element or window-relative point and a distance:

``` js
await app.scroll(observedPoint, "down", { pixels: 400 });
await app.getAXStateAndScreenshot();
```

Observe before acting again. Inspect screenshots when trees omit field values.
Sky waits for settling; skip animation delays. For clipboard snapshots, held
keys, drag handles, and other unbound methods, call {{guideTool}} with
{{apiGuide}}.
