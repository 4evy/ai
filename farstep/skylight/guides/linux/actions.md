# Act on the latest screenshot

Initialize `sky` with "start". Use `observedX` and `observedY` from the latest
authoritatively mapped image. Recapture after geometry, scale, rotation, or
output changes:

``` js
await sky.click({{waylandClick}});
var shots = await sky.get_screenshot();
for (const shot of shots) await nodeRepl.emitImage(shot.bytes);
```

Verify field focus and Control+A behavior before replacing text. Inspect both
receipt and app:

``` js
var textInput = {{waylandText}};
await sky.press_key({{waylandSelectAll}});
if (textInput.text === "") {
  await sky.press_key({{waylandBackspace}});
} else {
  var receipt = await sky.type_text(textInput);
  await nodeRepl.write(JSON.stringify(receipt, null, 2));
  if (receipt.status === "error") {
    throw new Error(`${receipt.code}: ${receipt.message}`);
  }
  if (
    receipt.partial ||
    receipt.submittedBytes !== Buffer.byteLength(textInput.text, "utf8")
  ) {
    throw new Error("Text input did not complete; read recovery before continuing");
  }
}
var shots = await sky.get_screenshot();
for (const shot of shots) await nodeRepl.emitImage(shot.bytes);
```

Set `textInput.text` to the intended text. For an empty replacement, BackSpace
deletes the selection; `type_text` changes nothing. Never use this sequence in
terminals: Control+A may move the cursor. Terminal paste may need
`paste_key: "Control_L+Shift_L+v"`.

Check `status`, `mechanism`, `clipboardChanged`, `submittedBytes`, and
`partial`. UTF-8 bytes measure submission, not app acceptance. Delivery varies
by backend. Paste may enter clipboard history or change the clipboard. Newlines
may submit commands or forms. On failure, capture does not run: read "recovery",
then observe. Never automatically replay or request new consent.

Choose a direction, pixel distance, and origin from the latest image. Replace
the example distance:

``` js
var scrollInput = {{waylandScroll}};
await sky.scroll(scrollInput);
var shots = await sky.get_screenshot();
for (const shot of shots) await nodeRepl.emitImage(shot.bytes);
```

Supply both `x` and `y` or neither. Observe before choosing another target.

Use keysyms such as `Return` and `Control_L+a`. Finish `drag_handle` with
`end()` before unrelated input. Reset, abort, or disconnection releases held
input. For signatures and constraints, call {{guideTool}} with {{apiGuide}}.
