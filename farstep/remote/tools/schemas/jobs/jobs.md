# jobs

## environment

shared (default) reloads .config/shell/environment.sh in the target user's
home. inherit keeps local PATH, locale, and XDG variables or the remote gateway
baseline. Then envFiles and env apply

## files

Source target shell files with auto-export before execution. Run and batch
paths use saved target cwd; step paths use batch cwd. Command cwd overrides
change neither base

## variables

Set literal variables after startup and envFiles; null unsets. Allow up to
{{VARIABLES}} shell identifiers except the reserved __ai_ prefix. Values must
be NUL-free and at most {{LENGTH}} characters. Launch arguments store values;
load secrets from target envFiles instead
