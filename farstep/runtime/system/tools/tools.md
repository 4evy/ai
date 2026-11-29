# tools

## execute

Run Bash on Linux or macOS or PowerShell on Windows with full system authority.
The Farstep system service limits output. Set a 1–{{MAX_SECONDS}} second budget

## instructions

Call helper.handshake once, then system.inspect to check the service or
system.exec to run a command as root or LocalSystem. Set timeout to the
intended budget in seconds (1–{{MAX_SECONDS}}). Farstep limits output per
stream, reports truncation, and never retries commands automatically
