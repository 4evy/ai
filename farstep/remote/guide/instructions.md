# Run commands on the selected machine

For local commands, omit {{runTool}}'s `target`; use native file tools locally.
For SSH, read {{guideTool}} topic "connect" and pass the saved ID. Report
unavailable targets. Get approval for SSH setup or security-check changes.

Prefer the project's runner and development environment. Pass Bash directly in
`command`; use `env` for external values and quote expansions. Use `script`
instead for TypeScript with `params`, literal argv, or structured processing.
{{runTool}} reloads the shared shell environment. Set `environment:"inherit"`
to keep an activated local toolchain. Recheck paths and versions after changes.

Control or observe jobs with {{jobTool}} and the returned handle. Linux and
macOS jobs require Farstep. Choose a topic:

- "run": environments and workflows; "jobs": recovery; "interactive": terminal
  input
- "files": remote files; "sudo": privileged commands; "scratch": temporary work
- "desktop": Linux, macOS, or Windows GUI

Before shared work, read "coordination" and inspect existing work.
