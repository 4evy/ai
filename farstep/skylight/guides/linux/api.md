# Skylight API reference

Source: {{referencePath}}

Call {{guideTool}} with {{startGuide}} first. The schemas below define supported
Linux methods, inputs, and text receipts. Do not assume other Sky methods exist.

Browsers use `cua`. Load "browser", discover a provider on this target, and
read its documentation before use.

See "start" for output choice and consent, "screenshots" for display, and
"actions" for input. Use only the latest mapped frame for pointer input;
recapture after display changes.

Call `sky.METHOD(INPUT)` for methods in `inputs`. `type_text` returns
`textResult`; other methods return `status: "ok"` or throw. Text error receipts
return `status: "error"`, `code`, and `message`. Errors without receipts and
missing success receipts throw. See "actions" for partial input and clipboard
effects.

Finish `drag_handle` with `end()` before unrelated input. Valid calls can still
fail for missing consent, stale frames, or unavailable compositor capabilities.

``` json
{{adapterReference}}
```
