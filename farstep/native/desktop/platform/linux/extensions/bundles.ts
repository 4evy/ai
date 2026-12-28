export type Bundle = {
  entry: string;
  output: string;
};

export const ready: Bundle = { entry: "native/ready.ts", output: "native/ready.js" };
export const broker: Bundle = {
  entry: "native/broker.ts",
  output: "native/broker.js",
};

export const bundles = [ready, broker];
