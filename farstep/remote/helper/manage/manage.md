# manage

## artifact

Build or copy the trusted Farstep Nix output into the target store. Supply its
absolute `/nix/store` path and use plan before activation

## activationgated

Maintenance remains gated. Inspect activation state, then resume upgrade with
this token. Before using upgrade with subcommand cancel, restore the original
Nix output
