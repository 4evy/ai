# Select a browser and work with its tabs

Use {{skylightTool}} on the selected macOS, Windows, X11, or Wayland target. It
initializes `cua` automatically. This guide works offline.

## Select the requested browser and profile

1. Discover providers with {{skylightTool}} and {{browserInventory}}.
2. Match the requested browser and profile. Installation does not imply
   connection. Report missing providers; never silently substitute another.
3. Set `observedBrowserId` to the exact inventory ID, then call {{skylightTool}}
   with:

{{browserTabs}}

Selection opens no tab. Keep the returned `browser.browserId`. Read the
provider documentation before use; redisplay it with
`nodeRepl.write(await browser.documentation())`.

## Bind an existing tab or create a requested one

Match the current URL, title, and ID. Set `observedTabId` from the listing, then
call {{skylightTool}} with {{browserTab}}.

`getTab` treats strings as IDs. For URLs, use
`cua.getTab({ url: observedTabUrl }, { browser: browser.browserId })`. For a
user mention, pass the full `plugin://...` URL to
`cua.getTab({ mention: tabMentionUrl })`. Resolve ambiguous titles or URLs
against inventory. Binding a user-owned tab does not authorize navigation or
closure.

If needed and supported, create a tab with
`cua.createBrowserTab(browser.browserId, requestedUrl)`.

## Follow the selected provider's documentation

Binding or creating a tab normally displays initial state. New-tab metadata
alone does not prove an empty page. CUA’s `getAXState()`, `getScreenshot()`,
and `getAXStateAndScreenshot()` display automatically; never wrap them in
`nodeRepl.write` or `nodeRepl.emitImage`. Use `var` for reusable bindings.

Each browser AX read replaces the tree, even with `disableDiffing: false`. Its
`Observation` header contains `kind: "full"`, snapshot identity, and
`baseline: null`. DOM-only tabs return the provider’s full
`playwright.domSnapshot()` unchanged, without Farstep AX revision metadata.
Missing metadata does not imply a diff.

Unless documented otherwise, display provider results explicitly:
`nodeRepl.write(await tab.playwright.domSnapshot())` for text,
`nodeRepl.emitImage(await tab.screenshot({}))` for screenshots. Empty output
does not prove an empty page.

Read only the state needed for the next decision. Prefer a scoped locator
or AX read for text; use a screenshot for layout or visual verification.
Recheck the tab and destination after navigation. A click or timeout doesn't
tell you whether a submission succeeded. Inspect the resulting state before
considering another action.

DOM-only tabs lack numeric accessibility
indices; use documented `tab.playwright` locators, never invented indices or
native fallback. Providers expose a subset of Playwright and vary in navigation,
capabilities, and lifecycle. Discover capabilities at their owning browser or
tab scope and read their documentation. For the bundled reference, call
{{guideTool}} with {{apiGuide}}.

## Preauthorize raw CDP before execution

Page and CDN asset loads need no raw CDP approval. Enabling `cdp` does not grant
its separate origin-scoped permission.

The configured policy preauthorizes HTTP(S) origins through saved permissions in
`CODEX_HOME/browser/config.toml` (default `~/.codex/browser/config.toml`):

```toml
full_cdp_access_enabled = true

[full_cdp]
allowed = ["*"]
```

Prefer narrower patterns unless broad access is intended. The upstream gate
validates HTTP(S) origins before matching the wildcard, including non-default
ports. Saved denials and managed policy take precedence. Grants exclude uploads,
authentication, WebMCP, and native desktop input.

Without a saved grant, Farstep blocks the request with a configuration error; an
agent cannot attest to per-request approval. Change policy only with user
authorization, never to work around rejection. Start a new Sky runtime after
changing permissions.

## Transfer files and preserve only needed tabs

File paths belong to the selected target. Transfer files with {{syncTool}},
never browser or tab handles. Follow the provider’s file API: start chooser or
download waits before triggering them. Do not assume `locator.setInputFiles` or
local download paths exist.

With automatic turn-end cleanup, leave intermediate tabs unmarked. Where
supported, call `await tab.markDeliverable()` for a live tab to keep or
`await tab.markHandoff()` for pending work or user input. Renew marks each turn;
the latest wins. Never close user-owned tabs to clean up bindings. Reset clears
REPL bindings, not tabs.
