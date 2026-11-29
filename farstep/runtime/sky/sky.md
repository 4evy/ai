# sky

## instructions

Control this machine's persistent Sky kernel:

1. Call helper.handshake and read skyBackend. Consult sky.reference for the
   selected API.
2. Call sky.prepare with a provisioning budget up to {{MINUTES}} minutes.
3. Include turn: { sessionId, turnId } in every js request. Keep both IDs
   stable across the user prompt's tool calls.
4. Call sky.turn.end with those IDs after the prompt. Browser providers release
   claimed tabs and clean up created tabs according to their documentation.
   Ending an unused turn starts no kernel.

Each connection owns separate bindings. js_reset clears bindings, not browser
tabs or native apps. Sky never retries code or input automatically.

Use sky.file.read and sky.file.write for size-limited, SHA-256-verified file
exchange. Writes check the current destination digest before replacement.

Select browsers from the target's inventory, not the caller's. Read each
selected browser's returned documentation and capabilities. upstream uses
bundled cua for native apps and available browsers. wayland uses the same CUA
browser providers but cannot target native apps or windows. For monitor access,
use `(await import("@oai/sky")).sky`; see the reference for supported methods.
