# Choose the tool for the task

Use {{runTool}} for commands; local and SSH jobs require Farstep. Omit
`target` locally. For SSH, read "connect" and pass the saved ID.

Use native file tools locally. For SSH files, use {{readTool}}, {{writeTool}},
{{editTool}}, or {{deleteTool}}.

- "run": shell commands, environments, TypeScript scripts, batches
- "jobs": output and recovery; "interactive": terminal input
- "files": remote files; "scratch": temporary work
- "coordination": shared work; "helper": installation and maintenance
- "sudo": privileged commands; "desktop": Linux, macOS, or Windows GUI
