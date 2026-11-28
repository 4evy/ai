// Managed terminal sessions use OMP's own presenters
export const superChat =
  process.env.SUPER_ENGINEERING_MANAGED_AGENT === "1" &&
  process.argv.some(
    (arg, index) =>
      arg === "--mode=rpc-ui" ||
      (arg === "--mode" && process.argv[index + 1] === "rpc-ui"),
  );
