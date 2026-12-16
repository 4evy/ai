import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { findUserDataDirInArgs } from "@oh-my-pi/pi-coding-agent/tools/browser/attach";
import { ToolError } from "@oh-my-pi/pi-coding-agent/tools/tool-errors";
import { isEnoent } from "@oh-my-pi/pi-utils/fs-error";
import type { Browser, LaunchOptions, PuppeteerNode } from "puppeteer-core";

export function needsBrowserWorkspace(headless: LaunchOptions["headless"]): boolean {
  return process.platform === "linux" && headless === false;
}

// The wrapper must receive SIGTERM to release its separate systemd scope
const workspaceBrowsers = new WeakSet<Browser>();

export function isWorkspaceBrowser(browser: Browser): boolean {
  return workspaceBrowsers.has(browser);
}

/** Keep upstream launch options intact and adapt only headed Linux launches */
export async function launchBrowser(puppeteer: PuppeteerNode, options: LaunchOptions) {
  if (!needsBrowserWorkspace(options.headless)) return puppeteer.launch(options);
  const ignored = options.ignoreDefaultArgs;
  const args =
    ignored === true
      ? (options.args ?? [])
      : (await puppeteer.defaultArgs(options)).filter(
          (arg) => !Array.isArray(ignored) || !ignored.includes(arg),
        );
  const launch = await adaptBrowserLaunch(
    options.executablePath ?? (await puppeteer.executablePath()),
    args,
    false,
    true,
  );
  // workspace run owns the scope and releases it on parent exit or closed stdin
  // TCP avoids unsupported pipe descriptors without detaching lease ownership
  const browser = await puppeteer.launch({
    ...options,
    ...launch,
    pipe: false,
    ignoreDefaultArgs: true,
  });
  workspaceBrowsers.add(browser);
  return browser;
}

export async function adaptBrowserLaunch(
  executablePath: string,
  args: string[],
  headless: boolean,
  rejectProfileReuse = false,
) {
  if (!needsBrowserWorkspace(headless)) return { executablePath, args };
  const dataHome = process.env.XDG_DATA_HOME;
  const helper = path.join(
    dataHome && path.isAbsolute(dataHome)
      ? dataHome
      : path.join(os.homedir(), ".local/share"),
    "farstep/current/bin/farstep-desktop",
  );
  try {
    await fs.access(helper, fs.constants.X_OK);
  } catch {
    throw new ToolError(
      "Headed Linux browsers require an installed Farstep with workspace isolation",
    );
  }
  // Chromium ignores switches after the terminator, including the ones we add
  if (args.includes("--")) {
    throw new ToolError("Isolated browser arguments cannot include a '--' terminator");
  }
  if (
    args.some(
      (arg) =>
        /^--ozone-platform(?:=|$)/.test(arg) && arg !== "--ozone-platform=wayland",
    )
  ) {
    throw new ToolError("Isolated Linux browsers require native Wayland, not X11");
  }
  const profile = findUserDataDirInArgs(args);
  if (!profile || !path.isAbsolute(profile) || args.includes("--user-data-dir")) {
    throw new ToolError(
      "An isolated Linux browser requires a dedicated absolute --user-data-dir",
    );
  }
  if (rejectProfileReuse) await assertProfileUnused(profile);
  return {
    executablePath: helper,
    args: [
      "workspace",
      "run",
      "--",
      executablePath,
      ...args.filter(
        (arg) =>
          !/^--remote-debugging-pipe(?:=|$)/.test(arg) &&
          arg !== "--ozone-platform=wayland",
      ),
      "--ozone-platform=wayland",
    ],
  };
}

async function assertProfileUnused(profile: string): Promise<void> {
  try {
    await fs.lstat(path.join(profile, "SingletonLock"));
    throw new ToolError(
      "The requested browser profile is already in use; refusing to reuse a window outside the isolated workspace",
    );
  } catch (error) {
    if (!isEnoent(error)) throw error;
  }
}
