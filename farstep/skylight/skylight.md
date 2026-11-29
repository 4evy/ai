# skylight

## sync

Copy up to {{LIMIT_MIB}} MiB between local and remote Sky targets with SHA-256
verification. The destination parent must exist. Set `expectedSha256: null` to
create a file or supply its current hash to replace it. Kernels and app handles
stay on their own machines.
