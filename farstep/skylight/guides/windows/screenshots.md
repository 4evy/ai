# Display app state and a screenshot

Select the app with "start", then capture:

``` js
await app.getAXStateAndScreenshot();
```

Sky displays screenshots automatically. Screenshot observations do not support
`emit: false`. Never re-emit the bytes or print base64.

For text only:

``` js
await app.getAXState();
```

Without accessibility state, use a fresh screenshot and supported coordinate
actions. After screenshot-only reads, fetch accessibility state before using
indices.

Coordinate input uses window-relative points and the app’s latest screenshot ID.
Recapture after window size, position, or content changes. AX-only reads clear
the mapping; recapture before coordinate input.
