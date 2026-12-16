import type { AssistantMessage } from "@oh-my-pi/pi-ai";
import { classifyMessage, Flag, is, isTransientStatus } from "@oh-my-pi/pi-ai/error";
import { extractProviderRetryHint } from "@oh-my-pi/pi-ai/utils/retry-after";
import { modelsAreEqual } from "@oh-my-pi/pi-catalog/models";
import type { ExtensionAPI, ExtensionContext } from "@oh-my-pi/pi-coding-agent";

const SOL = "openai-codex/gpt-6.2-sol";
export const DEFAULT_MODELS = `${SOL},openai-codex/gpt-6-luna`;
const COOLDOWN_MS = 5 * 60_000;
type Model = NonNullable<ExtensionContext["model"]>;

export interface Route {
  model: Model;
  key: string;
  fast: boolean;
  parent: boolean;
}

// Keep worker outages local: suppressing a registry selector would change chat routing
export class WorkerRoutes {
  private readonly retryAt = new Map<string, number>();

  *candidates(api: ExtensionAPI, ctx: ExtensionContext): Generator<Route> {
    const configured = api.getFlag("skylight-model");
    const selectors = (typeof configured === "string" ? configured : DEFAULT_MODELS)
      .split(",")
      .map((value) => value.trim());
    if (selectors.some((value) => !/^(@[^\s,]+|[^/\s]+\/\S+)$/.test(value)))
      throw new Error(
        "Use --skylight-model with comma-separated PROVIDER/MODEL or @role entries",
      );
    const speed = api.getFlag("skylight-speed");
    if (speed !== undefined && speed !== "fast" && speed !== "standard")
      throw new Error("Use --skylight-speed fast or standard");

    const parent = ctx.models.current();
    const seen = new Set<string>();
    let available: Model[] | undefined;
    for (const selector of [...selectors, undefined]) {
      // Exact provider IDs only: a fuzzy match could send screenshots elsewhere
      let model = parent;
      if (selector?.startsWith("@")) model = ctx.models.resolve(selector);
      else if (selector) {
        available ??= ctx.models.list();
        model = available.find((item) => `${item.provider}/${item.id}` === selector);
      }
      if (!model) {
        // OMP throttles discovery and coalesces in-flight refreshes. Don't wait
        // on a down provider when another model can serve this task
        if (selector) void ctx.modelRegistry.retryUnavailableDiscovery();
        continue;
      }
      if (selector && modelsAreEqual(model, parent)) continue;
      if (!model.input.includes("image") || model.supportsTools === false) continue;
      const key = `${model.provider}/${model.id}`;
      if (seen.has(key) || ctx.modelRegistry.isSelectorSuppressed(key)) continue;
      seen.add(key);
      const until = this.retryAt.get(key);
      if (until !== undefined) {
        if (until > Date.now()) continue;
        this.retryAt.delete(key);
      }
      yield {
        model,
        key,
        fast: speed === "fast" || (speed === undefined && key === SOL),
        parent: selector === undefined,
      };
    }
  }

  failure(route: Route, reply: AssistantMessage) {
    if (reply.errorFromAgentLoop || reply.errorInternal) return;
    const id = classifyMessage(reply);
    if (
      is(id, Flag.Abort) ||
      is(id, Flag.UserInterrupt) ||
      is(id, Flag.PayloadRejected)
    )
      return;
    if (is(id, Flag.ContentBlocked) && !is(id, Flag.AccountPolicy)) return;
    const status = reply.errorStatus;
    const message = reply.errorMessage ?? "";
    const tierRejected =
      status === 400 &&
      /fast mode|service_tier/i.test(message) &&
      /unsupported|not support/i.test(message);
    if (route.fast && (is(id, Flag.FastModeUnsupported) || tierRejected))
      return "standard";
    const unavailable =
      isTransientStatus(status) ||
      status === 404 ||
      status === 410 ||
      is(id, Flag.UsageLimit) ||
      is(id, Flag.Transient) ||
      is(id, Flag.Timeout) ||
      is(id, Flag.AuthFailed) ||
      is(id, Flag.AccountPolicy) ||
      is(id, Flag.OAuthExpiry);
    if (!unavailable) return;
    const delay = extractProviderRetryHint(
      reply.provider,
      reply.errorMessage,
      route.model.baseUrl,
    );
    this.retryAt.set(route.key, Date.now() + Math.max(COOLDOWN_MS, delay ?? 0));
    return "next";
  }
}
