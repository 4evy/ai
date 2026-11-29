# Access a remote desktop

Call {{desktopTool}} with {{inspectDesktop}} and your saved connection ID. Check
which operations are available, requestable or granted. SSH alone grants no
desktop access.

Request control with {{authorizeDesktop}}. On Linux, let the user select the
source and consent. macOS requests Screen Recording and Accessibility
permissions. Windows uses the installed interactive desktop task. Locked or
secure Windows desktops are unavailable. Read "screenshots" and "input" before
acting.
Capture alone does not grant input. Authorizing replaces this channel's
capture session, so use the new returned session ID and capture again before
pointer input. If another channel owns the control lease, coordinate a release
with that owner rather than retrying authorization or taking over its session.

The capture target does not switch an existing session between monitor and
window sources. Release this channel's session before choosing another source.

All three platforms support monitor and window capture. Native macOS and
Windows text input sends Unicode events without changing the clipboard.

Use `open` only when inspection reports support. It launches a URI in a managed
workspace without changing the selected capture source. Save `workspaceId` and
release it with {{releaseWorkspace}} when finished. Use the saved connection and
returned workspace ID. Check the result because occupied workspaces may be
retained.

Set `outputName` for direct input that needs an explicit output choice.
`release` closes control and releases held input, but leaves workspace leases
intact.

## Choose access on a Mac

Open `~/Applications/Farstep.app` on the Mac where the job will run. If its
background service is already running, use `open -n ~/Applications/Farstep.app`.
The macOS installer launches the same setup. **Set Up Access** offers the
steps below. You can skip any step. **Review Settings Only** goes straight to
the manual instructions without requesting anything. Cancel at the first
screen leaves privacy grants unchanged.

- **Requested by Farstep:** Screen & System Audio Recording for screen images;
  accessibility trust and event posting for control; Input Monitoring for
  listening to input. macOS may send you to Settings instead of showing an
  Allow button. Skip monitoring if you only need to send input.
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
- **Chosen in Settings:** In **Privacy & Security**, select Farstep in **Full
  Disk Access** for protected data. For control, look for **System & App
  Protection Override** on 27.3, **Device Control and Data Access** on 27.2,
  or **Accessibility** on older systems. On macOS 27, another developer's app
  containers can be denied without a prompt; review **Files & Folders** for
  the specific container. App Management is for updating or deleting apps,
  not reading their data. Developer Tools is for running software that does
  not meet system security policy; neither is required for desktop control.

[Apple's 27.3 beta 2 release notes][notes] describe new grants, not a universal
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
