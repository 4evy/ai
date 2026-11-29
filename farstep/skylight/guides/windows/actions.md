# Act on fresh app state

Select the app with "start". For an editable control supporting `setValue`,
take `observedElementIndex` from the latest tree, set the value, then observe:

The `Observation:` header identifies a full replacement tree: `kind: "full"`,
unique `snapshotId`, and `baseline: null`. Unavailable state is not an empty
tree. These fields neither authorize input nor replace screenshot identity.

``` js
var field = { index: observedElementIndex, value: "replacement text" };
await app.setValue(field.index, field.value);
await app.getAXStateAndScreenshot();
```

Set `field.value` to the intended text. If `setValue` fails or lacks support,
inspect before switching methods: the field may have changed. Never loop over
cached indices. Clear supported fields with `setValue` and an empty string, not
an empty paste.

Use documented key names. Batch short sequences only with known focus and no
intermediate UI choice. Windows paste uses the `typeText` path and accepts plain
text only:

``` js
var pasteText = "First line\nSecond line";
await app.paste(pasteText, { format: "text" });
await app.getAXStateAndScreenshot();
```

Supply the intended `pasteText`. Verify focus and destination first: newlines
can submit commands, forms, or messages. Windows lacks `selectText` and held
mouse or key actions.

Use only listed secondary actions. For inaccessible controls, use fresh
window-relative screenshot coordinates. To scroll, choose a point inside the
scroll area and a pixel distance:

``` js
await app.scroll(observedPoint, "down", { pixels: 400 });
await app.getAXStateAndScreenshot();
```

Observations wait for capture; skip animation delays and extra clicks. For
signatures, call {{guideTool}} with {{apiGuide}} or
`await cua.rewriteDocumentation()`.
