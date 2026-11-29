# Act on fresh app state

Select the app with "start". For an editable control supporting `setValue`,
take `observedElementIndex` from the latest tree, set the value, then observe:

``` js
var field = { index: observedElementIndex, value: "replacement text" };
await app.setValue(field.index, field.value);
await app.getAXStateAndScreenshot();
```

Set `field.value` to the intended text. If `setValue` fails or lacks support,
inspect before switching methods: the field may have changed. Never loop over
cached indices.

Every app observation, including initial `getApp()` state, replaces the previous
tree. Its `Observation:` header contains `kind: "full"`, a unique `snapshotId`
, and `baseline: null`. Discard old indices: full reads can renumber controls.
Farstep ignores `disableDiffing: false` because upstream lacks reliable diff and
baseline metadata. Browser observations follow a separate contract.

If the editable element supports text selection, use a fresh
`observedElementIndex` and the exact observed text:

``` js
await app.selectText(observedElementIndex, "Friday", {
  prefix: "Meet on ",
  suffix: " at noon",
  selectionType: "text",
});
await app.getAXStateAndScreenshot();
```

Disambiguate repeated matches with their immediate `prefix` and `suffix`.
`selectionType: "text"` selects the phrase; `"cursor_before"` and
`"cursor_after"` position the cursor at its boundaries. Observe the selection
before typing or pasting.

Batch short keyboard or typing sequences only with known focus and no
intermediate UI choice. Use documented key names. Prefer `app.paste` for
multiline or formatted text. It restores the macOS pasteboard afterward. Verify
focus and destination first: newlines can submit commands, forms, or messages.

Use `pressKey` for keys and chords, `typeText` for literal text or punctuation.
If Unicode input fails, inspect the value before using supported `setValue` or
`app.paste(text, { format: "text" })`. Never append a full copy after partial
input.

Set content and format together. For example:

``` js
var pasteText = "<p>First line</p><p>Second line with <strong>emphasis</strong></p>";
var pasteOptions = { format: "html" };
await app.paste(pasteText, pasteOptions);
await app.getAXStateAndScreenshot();
```

Replace `pasteText` with the intended content. Choose a supported format: `"md"`
for formatted Markdown, `"html"` for HTML, or `"text"` for literal markup. Clear
supported fields with `setValue` and an empty string, not an empty paste.
Browser paste does not share the macOS clipboard guarantee.

Use only listed secondary actions. For inaccessible controls, use fresh
window-relative screenshot coordinates. Observations wait for capture; skip
animation delays and extra clicks. For signatures, call {{guideTool}} with
{{apiGuide}} or `await cua.rewriteDocumentation()`.
