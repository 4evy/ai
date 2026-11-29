import { McpSession } from "@ai/toolkit/mcp/session/session";
import type { Client } from "@modelcontextprotocol/sdk/client/index.js";
import type { Transport } from "@modelcontextprotocol/sdk/shared/transport.js";
import { Effect } from "effect";
import * as v from "valibot";
import {
  type HelperIdentity,
  helperHandshakeSchema,
  structuredResult,
} from "../../protocol/identity";
import { boundRequest } from "../bounds";

export function acquireHelperSession(
  client: Client,
  transport: Transport,
  options: { closedMessage: string; timeout?: number; timeoutMessage?: string },
  validate?: (identity: HelperIdentity) => void,
) {
  return McpSession.acquireEffect(
    client,
    transport,
    {
      ...options,
      requestMode: "request",
      beforeCall: boundRequest,
      operation: { name: "helper.call", component: "helper" },
    },
    Effect.fnUntraced(function* (session: McpSession) {
      // Negotiation has its own deadline, independent of later tool calls
      const result = yield* session.callEffect("helper.handshake", {}, 30_000);
      return yield* Effect.try({
        try: () => {
          const identity = v.parse(helperHandshakeSchema, structuredResult(result));
          validate?.(identity);
          return identity;
        },
        catch: (error) => error,
      });
    }),
  );
}
