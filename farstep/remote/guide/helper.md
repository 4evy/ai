# Maintain Farstep

1. Inspect with {{helperTool}} and {{inspectHelper}}, then preview the
   operation (upgrade example: {{planHelper}}). Substitute your saved ID for
   `CONNECTION_ID`. Neither call requires an installed helper.
2. Follow the target-specific plan, including artifact requirements, step
   order, and warnings. Use a trusted, compatible artifact. Keep the original
   package for recovery. Farstep neither installs package managers nor adds
   repositories.
3. Coordinate system-wide changes: busy checks cover only the connected user.
   Before upgrading or uninstalling, stop that user's jobs and release desktop
   control and workspace leases. Uninstalling preserves history.

## Recover from failure

Package changes don't roll back automatically. Inspect package and helper
state, then follow the recovery instructions to resume with `maintenanceToken`.
To cancel an upgrade, restore the original package before submitting
`action:"upgrade"`, `subcommand:"cancel"`, and the returned token.

## Check script compatibility

Readiness checks verify the broker and selected package's script runner.
Status reports `scriptRunner.api`, `scriptRunner.generation`, and canonical
`packagePath`. The documented `cmd`, `Env`, and native Effect globals require
`cmd-env-effect-v1`; an older TypeScript capability isn't sufficient.

Negotiation runs no user script. If it fails, upgrade and activate Farstep,
then disconnect and reconnect before launching scripts. Existing jobs remain
inspectable through their saved installation, scope, and native identity.
External activation reroutes new launches without replaying operations or
discarding saved routes.

After extension updates, reload the agent host for revised guides and code.
