export const RULES_FILENAME = "workspaces.conf";
export const SLOT_COUNT = 32;
export const label = (slot: number) => `farstep-slot-${slot}`;
export const workspace = (slot: number) => `Farstep ${slot}`;

export function rules(hash: string): string {
  const lines: string[] = [];
  for (let slot = 1; slot <= SLOT_COUNT; slot++) {
    const criteria = `[app_id="^${label(slot)}$"]`;
    lines.push(
      `assign ${criteria} workspace ${JSON.stringify(workspace(slot))}`,
      `no_focus ${criteria}`,
    );
  }
  lines.push(
    `exec_always --no-startup-id gjs -m "@PACKAGE@/share/farstep/native/ready.js" ${hash}`,
    "",
  );
  return lines.join("\n");
}
