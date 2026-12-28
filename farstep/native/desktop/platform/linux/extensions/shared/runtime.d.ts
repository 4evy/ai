declare module "gi://GLibUnix" {
  import type GLib from "gi://GLib";

  const GLibUnix: {
    signal_add_full(
      priority: number,
      signal: number,
      callback: GLib.SourceFunc,
    ): number;
  };
  export default GLibUnix;
}
