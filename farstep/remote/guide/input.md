# Send input to the observed frame

Call {{inputTool}} with the saved connection, authorized session ID, and
action. For clicks, use both frame identifiers from the latest capture:

{{clickFrame}}

Substitute the returned IDs and unquoted pixel coordinates for `OBSERVED_X`
and `OBSERVED_Y`. If authorization or mapping is missing, resolve it and
recapture before input.

Success confirms submission, not app acceptance. Inspect the app after partial
or interrupted input. Text receipts report `mechanism`, `clipboardChanged`,
`submittedBytes`, and `partial`, not subsequent key or pointer actions.

Some backends paste through the clipboard. Check the destination's paste
shortcut and newline handling. Paste can change clipboard contents and history.
