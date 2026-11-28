import { run } from "@ai/runtime/effect/effect";
import type { ExtensionAPI } from "@oh-my-pi/pi-coding-agent";
import { toError } from "@oh-my-pi/pi-utils/type-guards";
import { Deferred } from "effect";
import type { Gateway } from "farstep/client/jobs/gateway";
import { assertIdentity } from "farstep/client/jobs/recovery";
import type {
  JobCompletionNotification,
  JobSnapshot,
} from "farstep/protocol/jobs/protocol";
import { REMOTE_TOOLS } from "farstep/remote/tools/names";
import { completionSummary } from "./completion/summary";
import { COMPLETION_TYPE, ENTRY_TYPE, JOB_RECORD_VERSION, nativeKey } from "./records";
import type { JobSession } from "./session";
import type { DeliveryRecord, JobRecord, JobView, Result, Scope } from "./types";

export async function deliverCompletion(
  session: JobSession,
  api: ExtensionAPI,
  scope: Scope,
  client: Gateway,
  notification: JobCompletionNotification,
): Promise<boolean> {
  assertCompletion(session, scope, client, notification);
  const completed = notification.snapshot;
  // Internal sudo calls return synchronously and have no user-addressable handles
  if (completed.name.startsWith("remote-sudo-internal-")) return true;
  const key = nativeKey(client.installationId, scope.scopeId, completed.id);
  const firstWait = foregroundWait(session, scope, completed.name);
  if (firstWait) await firstWait;
  if (scope.deliveries.get(key)?.delivered) return true;
  const { job, view, unavailable } = await completionView(
    session,
    scope,
    client,
    completed,
  );
  const dispatchWait = foregroundWait(session, scope, completed.name);
  if (dispatchWait) await dispatchWait;
  if (scope.deliveries.get(key)?.delivered) return true;
  const deliveredAt = Date.now();
  const finishedAt = completed.exitedAt;
  let result: Result;
  if (job && view) {
    // Rebase unread bytes only at dispatch, after any concurrent foreground response
    result = session.result(scope, job, view.snapshot, view.logs, {
      consume: false,
      finishedAt,
      deliveredAt,
      completionId: notification.completionId,
    });
  } else {
    result = unavailableResult(scope, client, notification, unavailable, deliveredAt);
  }
  const details = { ...result.details, completionId: notification.completionId };
  const { title, meta } = completionSummary(details);
  const rpcDisplay = [title, completed.name, ...meta].join(" · ");

  api.sendMessage(
    {
      customType: COMPLETION_TYPE,
      content: result.content,
      display: true,
      details: { ...details, rpcDisplay },
    },
    // Aside reaches the next step boundary without interrupting an in-flight tool
    { deliverAs: "aside", triggerTurn: true },
  );
  if (job && view) {
    session.consume(scope, job, view.snapshot, view.logs, {
      markDelivered: true,
      completionId: notification.completionId,
      deliveredAt,
    });
  } else {
    recordUnavailableDelivery(api, scope, client, notification, key, deliveredAt);
  }
  // The caller acknowledges upstream only after this accepted, persisted delivery
  return true;
}

function foregroundWait(
  session: JobSession,
  scope: Scope,
  name: string,
): Promise<void> | undefined {
  if (!scope.foreground.has(name)) return undefined;
  return wait();

  async function wait(): Promise<void> {
    for (;;) {
      const foreground = scope.foreground.get(name);
      if (!foreground) break;
      await run(Deferred.await(foreground.done));
      session.assertCurrent(scope);
    }
  }
}

async function completionView(
  session: JobSession,
  scope: Scope,
  client: Gateway,
  completed: JobSnapshot,
) {
  const record = scope.all.get(completed.name);
  let job: JobRecord | undefined;
  let view: JobView | undefined;
  let unavailable = "Managed metadata is absent from this session tree";
  if (record) {
    try {
      if (record.kind === "job") assertIdentity(record, completed);
      const inspected = await session.inspect(scope, client, record);
      job = inspected.job;
      assertIdentity(job, completed);
      view = await session.logs(scope, client, job, inspected.snapshot);
    } catch (error) {
      session.assertCurrent(scope);
      unavailable = `Managed metadata/logs could not be used: ${toError(error).message}`;
    }
  }
  return { job, view, unavailable };
}

function unavailableResult(
  scope: Scope,
  client: Gateway,
  notification: JobCompletionNotification,
  unavailable: string,
  deliveredAt: number,
): Result {
  const completed = notification.snapshot;
  const finishedAt = completed.exitedAt;
  const code = completed.exitCode;
  return {
    content: [
      {
        type: "text",
        text: JSON.stringify({
          job: {
            name: completed.name,
            nativeId: completed.id,
            owner: scope.owner,
            installationId: client.installationId,
            scopeId: scope.scopeId,
            state: completed.state,
            lifecycle: completed.state === "unknown" ? "unknown" : "terminal",
            exitCode: code,
            exitReason: completed.exitReason,
            startedAt: completed.startedAt,
            finishedAt,
            lifetime: completed.persist ? "persist" : "session",
          },
          observation: {
            completionId: notification.completionId,
            deliveredAt,
            ...(finishedAt === undefined
              ? {}
              : { deliveryDelayMs: Math.max(0, deliveredAt - finishedAt) }),
          },
          output: { state: "unavailable", reason: unavailable },
          recovery: {
            next: {
              tool: REMOTE_TOOLS.job,
              action: "status",
              job: completed.name,
            },
            requiresCurrentBranchMetadata: true,
          },
        }),
      },
    ],
    details: {
      job: completed.name,
      state: completed.state,
      nativeId: completed.id,
      owner: scope.owner,
      installationId: client.installationId,
      scopeId: scope.scopeId,
      remoteState: code === undefined ? "unknown" : "completed",
      newOutput: "",
      compact: true,
      completionOutputUnavailable: true,
      notices: [`Output unavailable: ${unavailable}`],
      deliveredAt,
      ...(finishedAt !== undefined
        ? {
            finishedAt,
            deliveryDelayMs: Math.max(0, deliveredAt - finishedAt),
            wallTimeMs: Math.max(0, finishedAt - completed.startedAt),
          }
        : {}),
      ...(code !== undefined ? { remoteExitCode: code, exitCode: code } : {}),
      lifetime: completed.persist ? "persist" : "session",
    },
    isError: code === undefined || code !== 0,
  };
}

function recordUnavailableDelivery(
  api: ExtensionAPI,
  scope: Scope,
  client: Gateway,
  notification: JobCompletionNotification,
  key: string,
  deliveredAt: number,
): void {
  const completed = notification.snapshot;
  const finishedAt = completed.exitedAt;
  const delivery: DeliveryRecord = {
    ...scope.deliveries.get(key),
    version: JOB_RECORD_VERSION,
    kind: "delivery",
    name: completed.name,
    owner: scope.owner,
    installationId: client.installationId,
    scopeId: scope.scopeId,
    nativeId: completed.id,
    delivered: true,
    completionId: notification.completionId,
    deliveredAt,
    ...(finishedAt !== undefined ? { finishedAt } : {}),
    ...(completed.exitCode !== undefined ? { remoteExitCode: completed.exitCode } : {}),
  };
  scope.deliveries.set(key, delivery);
  api.appendEntry(ENTRY_TYPE, delivery);
}

function assertCompletion(
  session: JobSession,
  scope: Scope,
  client: Gateway,
  notification: JobCompletionNotification,
): void {
  session.assertCurrent(scope);
  if (
    notification.owner !== scope.owner ||
    notification.snapshot.owner !== scope.owner ||
    client.scopeId !== scope.scopeId
  )
    throw new Error("Remote completion owner/scope mismatch");
}
