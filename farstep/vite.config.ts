import { defineConfig } from "vite";
import { runtimeConfig } from "../tools/scripts/vite/vite.ts";

const moduleRoots: string[] = JSON.parse(process.env.AI_BUILD_MODULE_ROOTS ?? "[]");

export default defineConfig(runtimeConfig("farstep", moduleRoots));
