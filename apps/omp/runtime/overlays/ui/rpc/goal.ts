import type {
  RpcGoalCommand,
  RpcGoalResult,
} from "@oh-my-pi/pi-coding-agent/modes/rpc/rpc-goal";

type GoalState = NonNullable<RpcGoalResult["state"]> | undefined;

interface GoalCommandHost {
  settled(): Promise<void>;
  state(): GoalState;
  handle(command: RpcGoalCommand): Promise<RpcGoalResult>;
  replace(objective: string): Promise<void>;
  budget(input: string): Promise<void>;
}

const HELP =
  "Usage: /goal [objective|set <objective>|show|pause|resume|drop|budget <N|off>]";

export function readGoalBudget(state: GoalState, input: string): number | undefined {
  if (
    !state?.enabled ||
    (state.goal.status !== "active" && state.goal.status !== "budget-limited")
  ) {
    throw new Error(
      state?.goal.status === "paused"
        ? "Resume the goal before adjusting the budget."
        : "No active goal.",
    );
  }
  if (input.toLowerCase() === "off") return undefined;
  const budget = /^\d+$/.test(input) ? Number(input) : NaN;
  if (!Number.isSafeInteger(budget) || budget <= 0) {
    throw new Error("Usage: /goal budget <positive integer|off>");
  }
  return budget;
}

function describeGoal(state: GoalState): string {
  const goal = state?.goal;
  if (!goal) return "No goal set.";
  const budget =
    goal.tokenBudget === undefined
      ? `${goal.tokensUsed} used (no budget)`
      : `${goal.tokensUsed} / ${goal.tokenBudget} (${Math.max(0, goal.tokenBudget - goal.tokensUsed)} left)`;
  return [
    `Objective: ${goal.objective}`,
    `Status: ${goal.status}`,
    `Tokens: ${budget}`,
    `Time spent: ${goal.timeUsedSeconds} seconds`,
  ].join("\n");
}

/** Text commands reuse the structured RPC controller for goal mutations */
export async function runRpcGoalCommand(
  args: string,
  host: GoalCommandHost,
): Promise<string> {
  const trimmed = args.trim();
  const match = /^(\S+)(?:\s+([\s\S]*))?$/.exec(trimmed);
  const action = match?.[1]?.toLowerCase();
  const rest = match?.[2]?.trim() ?? "";
  await host.settled();
  if (!action) return `${describeGoal(host.state())}\n\n${HELP}`;
  if (
    rest &&
    (action === "show" ||
      action === "pause" ||
      action === "resume" ||
      action === "drop")
  ) {
    throw new Error(`Usage: /goal ${action}`);
  }
  switch (action) {
    case "show":
      break;
    case "pause":
      if (!host.state()?.enabled) throw new Error("No active goal to pause.");
      await host.handle({ op: "pause" });
      break;
    case "resume":
      await host.handle({ op: "resume" });
      break;
    case "drop":
      if (!host.state()?.goal) return "No goal set.";
      await host.handle({ op: "drop" });
      return "Goal dropped. No goal set.";
    case "budget":
      await host.budget(rest);
      break;
    case "set":
      if (!rest) throw new Error("Usage: /goal set <objective>");
      await host.replace(rest);
      break;
    default:
      await host.handle({ op: "create", objective: trimmed });
  }
  return describeGoal(host.state());
}
