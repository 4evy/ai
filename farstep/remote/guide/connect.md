# Connect to an SSH target

1. Call {{connectTool}} with {{connectTarget}}: a configured hostname, OpenSSH
   alias, or `user@host`. See the schema for options. This saves a profile
   without installing software.
2. Check the returned `cwd` and host facts before execution. Use the ID as
   {{runTool}}'s `target` or the file tools' `connection`. Skip connection
   setup for local commands.

Discovery grants no access. If discovery fails, specify a host or alias.
Get approval before changing SSH setup, authentication, or host-key checks.

Cleanup drains the shared SSH master without closing other OMP sessions'
active helper channels. Each session owns its jobs' lifetimes.
