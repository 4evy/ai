import type { ExtensionContext } from "@oh-my-pi/pi-coding-agent";

// RPC tool UI is independent of extension UI, including under --no-ui
export function superChat(ctx: ExtensionContext): boolean {
  return (
    ctx.mode === "rpc" &&
    ctx.toolContext?.hasUI === true &&
    process.env.SUPER_ENGINEERING_MANAGED_AGENT === "1"
  );
}
