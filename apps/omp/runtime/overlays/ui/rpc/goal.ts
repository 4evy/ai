import { remainingTokens } from "@oh-my-pi/pi-coding-agent/goals/runtime";
import type {
  RpcGoalCommand,
  RpcGoalResult,
} from "@oh-my-pi/pi-coding-agent/modes/rpc/rpc-goal";
import { parseSubcommand } from "@oh-my-pi/pi-coding-agent/slash-commands/helpers/parse";

type GoalState = RpcGoalResult["state"] | undefined;

interface GoalCommandHost {
  handle(command: RpcGoalCommand): Promise<RpcGoalResult>;
  replace(objective: string): Promise<RpcGoalResult>;
  budget(input: string): Promise<RpcGoalResult>;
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
      : `${goal.tokensUsed} / ${goal.tokenBudget} (${remainingTokens(goal)} left)`;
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
  const { verb: action, rest } = parseSubcommand(args);
  let result = await host.handle({ op: "get" });
  if (!action) return `${describeGoal(result.state)}\n\n${HELP}`;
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
      if (!result.state?.enabled) throw new Error("No active goal to pause.");
      result = await host.handle({ op: "pause" });
      break;
    case "resume":
      result = await host.handle({ op: "resume" });
      break;
    case "drop":
      if (!result.goal) return "No goal set.";
      await host.handle({ op: "drop" });
      return "Goal dropped. No goal set.";
    case "budget":
      result = await host.budget(rest);
      break;
    case "set":
      if (!rest) throw new Error("Usage: /goal set <objective>");
      result = await host.replace(rest);
      break;
    default:
      result = await host.handle({ op: "create", objective: args.trim() });
  }
  return describeGoal(result.state);
}
