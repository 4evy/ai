# Run a privileged command

Use {{systemTool}} for unattended root commands on Linux or macOS. Root can
make permanent changes and launch independent services. Farstep never retries
privileged commands.

1. Select `target` (default `local`, otherwise a saved SSH ID). Check grant
   readiness with `action:"inspect"`.
2. Supply `action:"exec"`, `command`, an absolute `cwd` (default `/`), and
   `timeout` in seconds (default {{defaultSeconds}}, maximum
   {{maximumSeconds}}).
3. Check truncation: each stream allows {{outputKiB}} KiB. Exit 124 can mean a
   watchdog timeout or the command's own exit code.

## Manage unattended access

Run `farstep system enable` once on the target. It privately uses the available
sudo credential to install a root-owned launcher and per-user sudo grant.
Check with `farstep system status` or `farstep system exec --command 'id -u'`.
Revoke with `farstep system disable` when uninstalling: the grant survives
upgrades and removal.

Other MCP clients use `farstep system connect`, negotiate `helper.handshake`,
then call `system.inspect` or `system.exec`.

## Use sudo over SSH

Use {{sudoTool}} on a saved connection with Farstep job support. Set `timeout`
to bound execution. To inspect the effective user ID, use {{sudoIdentity}},
substituting the saved ID for `CONNECTION_ID`.

The tool tries configured unattended authentication first. If necessary, supply
an available password for the authorized task. Prefer the prompt: it sends
credentials through stdin. Both the prompt and `password` field accept
plaintext. Missing or cancelled credentials stop execution.

There is no public job handle or PTY. For interactive use, select a remote
target in {{runTool}} and authenticate separately. If the outcome is unknown,
inspect before retrying: the command may have run.
