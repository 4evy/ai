# Access a remote desktop

SSH does not grant desktop access. Use your saved connection ID to inspect
capabilities, obtain consent, and capture the selected monitor or window.

1. Call {{desktopTool}} with {{inspectDesktop}}. Check which operations are
   available, which you can request, and which the user has granted.
2. Request control with {{authorizeDesktop}}. On Linux, the user selects a
   source and consents. On macOS, capture requires screen recording; control
   also needs Accessibility trust and permission to post input events. Windows
   uses the installed interactive desktop task and cannot access locked or
   secure desktops.
3. Read "screenshots" and "input" before acting. Capture alone never grants
   input. Authorization replaces this channel's capture session: use the new
   session ID and capture again before pointer input. To change between a
   monitor and a window, release the session first. If another channel holds
   the control lease, coordinate release with its owner; don't take it over.
4. Set `outputName` if direct input requires a specific output. On macOS and
   Windows, native text input sends Unicode events without using the clipboard.
5. Call `release` to close control and release held input. Workspace leases
   remain active.

## Check Sway support on Linux

Farstep supports only Sway for Linux desktop access. Jobs and file operations
don't need a graphical session. The desktop service requires an active
`sway-session.target` and `SWAYSOCK` and `WAYLAND_DISPLAY` in the systemd user
manager's environment.

Run `farstep-desktop inspect` in the Sway session to check `sources` and each
operation's `reason` without prompting. Capture uses the ScreenCast portal
(for example, `xdg-desktop-portal-wlr`). Control uses Sway's Wayland protocols
and requires a monitor and the user's exact `outputName`, not a window.
Clipboard support is separate; capture never grants paste access.

Workspace launch doesn't depend on the capture portal. Install the Farstep
workspace rules, then put `include "/absolute/path/to/farstep/workspaces.conf"`
as the first non-comment line of your Sway config and reload it. The installer
and Home Manager put the rules under `$XDG_CONFIG_HOME/farstep` (normally
`~/.config/farstep`).
If `open` is unavailable, check its reported prerequisite instead of repeating
the portal prompt.

## Open and release a managed workspace

Use `open` only if inspection reports support. It opens a URI without
changing the capture source. Save `workspaceId`. When finished, call
{{releaseWorkspace}} with the same connection and workspace ID. Check the
result: an occupied workspace may remain open.

## Choose access on a Mac

Open `~/Applications/Farstep.app` on the Mac where the job will run. If its
background service is already running, use `open -n ~/Applications/Farstep.app`.
The macOS installer launches the same setup. **Set Up Access** offers the
steps below. You can skip any step. **Review Settings Only** goes straight to
the manual instructions without requesting anything. Cancel at the first
screen leaves privacy grants unchanged.

- **Screen recording:** Allow Screen & System Audio Recording for screenshots
  and control sessions. Capture alone doesn't need app control.
- **App control:** Farstep checks both Accessibility API trust and event
  posting. Neither guarantees delivery to the intended app. If macOS asks,
  approve that app on the Mac. After revocation, authorize a new session.
- **Spaces:** On macOS 27.3 or later, Farstep checks access to WindowManager
  (`com.apple.WindowManager`) separately. Allow it to manage isolated
  workspaces through Mission Control. Skip it for ordinary input.
- **Input Monitoring:** Listening is optional. Skip it for capture, clicks,
  typing and workspace management.
- **Files & Folders:** Farstep offers to check read access to Desktop,
  Documents, Downloads, and mounted network or removable volumes. Choose the
  locations your jobs will use. Accessing one can trigger a Files & Folders
  prompt. A successful check applies to that location; it does not establish
  Full Disk Access.
- **Automation:** Choose a running app by its bundle identifier. Farstep asks
  macOS whether it may send Apple events to that app without sending a command.
  Approval covers that sender and target, not every app. Review existing
  decisions in **Privacy & Security → Automation**.
- **Local Network (macOS 15 or later):** Enter the IP address and TCP port of
  a service on your LAN. Farstep tries one connection, then closes it without
  sending credentials or application data. The OS permission covers local
  network access for the app, not just that server. A timeout or refusal does
  not prove denial. Review **Privacy & Security → Local Network**. Allowing
  incoming traffic in the firewall does not grant this permission.
- **Chosen in Settings:** In **Privacy & Security**, select Farstep in
  **Full Disk Access** for protected data. For control, look for
  **System & App Protection Override** on 27.3 or later,
  **Device Control and Data Access** on 27.0–27.2, or **Accessibility** on older
  systems. On macOS 27, another developer's app containers can be denied without
  a prompt; review **Files & Folders** for the specific container. App
  Management is for updating or deleting apps, not reading their data. Developer
  Tools is for running software that does not meet system security policy;
  neither is required for desktop control.

[Apple's 27.3 release notes][notes] describe new grants, not a universal
permission. Existing grants remain. Accessibility is separate from System &
App Protection Override. In each applicable pane, select Farstep from the
list. Prefer **Choose Folder** or **Choose Apps**; for each app select **Ask
First** or **At Any Time**. If you intend unrestricted access, Apple's
[Settings walkthrough][settings] explains **Bypass System Protections**:
confirm the listed risks, turn on the selected grant and authenticate in
Settings. This can expose messages and browser data, or allow control of
background apps and monitoring of keystrokes. The choice is yours for each
grant; opening Settings or passing a desktop preflight proves neither.

Retry the intended operation after granting access; relaunch the requesting
app if macOS asks. A grant to Farstep need not apply to a separately launched
tool or another user. To narrow or revoke access, return to the same pane;
remove a broad grant before adding back only the desired folders or apps.

**Administrator access is separate.** The macOS installer enables Farstep's
privileged launcher and configures its firewall rules. `farstep system status`
inspects this grant; `farstep system disable` revokes it. Root is not privacy
consent. Neither root nor the two broad privacy grants disable [System
Integrity Protection][sip], unseal the system volume, unlock a FileVault disk,
or supply restricted Apple entitlements. Keychain items can still require
their own authentication. Farstep does not implement camera, microphone,
Contacts, Calendars, Reminders, Photos, location, or other personal-data APIs;
its desktop setup cannot preapprove these for other software.

[notes]: https://developer.apple.com/documentation/macos-release-notes/macos-27_3-release-notes
[settings]: https://support.apple.com/en-us/149699
[sip]: https://support.apple.com/en-us/102149
