import { runBroker } from "../shared/broker";
import { SwayRouter } from "./sway";

await runBroker(new SwayRouter());
