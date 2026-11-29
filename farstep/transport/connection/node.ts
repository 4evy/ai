import { Lifetime } from "@ai/runtime/effect/effect";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { Effect, Record as Records, Struct } from "effect";
import { MAX_RESPONSE_BYTES } from "../../protocol/desktop/desktop";
import type { HelperIdentity } from "../../protocol/identity";
import { assertDesktopHelper } from "../desktop/desktop";
import { acquireHelperSession } from "./session";

// The MCP SDK supplies its safe platform environment; add desktop session paths
const HELPER_ENVIRONMENT_KEYS = [
  "XDG_RUNTIME_DIR",
  "XDG_STATE_HOME",
  "XDG_DATA_HOME",
] as const;

export interface NodeHelperConnection {
  identity: HelperIdentity;
  callEffect(
    name: string,
    args: Record<string, unknown>,
  ): Effect.Effect<CallToolResult, unknown>;
  call(
    name: string,
    args: Record<string, unknown>,
    signal?: AbortSignal,
  ): Promise<CallToolResult>;
  close(): Promise<void>;
}

export function connectNodeHelper(
  command: string,
  args = ["desktop", "connect"],
  signal?: AbortSignal,
): Promise<NodeHelperConnection> {
  const lifetime = new Lifetime();
  return lifetime.acquire(
    Effect.gen(function* () {
      const env = Records.filter(
        Struct.pick(process.env, HELPER_ENVIRONMENT_KEYS),
        (value) => value !== undefined,
      );
      const { session, value: identity } = yield* acquireHelperSession(
        new Client({ name: "ai-desktop-client", version: "1.0.0" }),
        new StdioClientTransport({
          command,
          args,
          env,
          stderr: "ignore",
          maxBufferSize: MAX_RESPONSE_BYTES,
        }),
        { closedMessage: "Helper channel is closed; reset and observe again" },
        assertDesktopHelper,
      );
      return {
        identity,
        callEffect: session.callEffect.bind(session),
        call: session.call.bind(session),
        close: () => lifetime.close(),
      };
    }),
    signal,
  );
}
