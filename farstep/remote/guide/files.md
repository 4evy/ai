# Work with remote files

Supply a saved `connection` and a literal absolute, `~/`, or connection-relative
path. Transfers need no helper and support up to {{fileMiB}} MiB.

1. Read a range with {{readTool}} and {{readFileRange}}. For directories, use
   `offset` and `limit` instead of `selector`. Check for errors and truncation.
2. To reject stale edits, pass the returned whole-file `sha256` to {{editTool}}:

{{editFile}}

Substitute the connection, path, old and new text, and `FULL_FILE_SHA256`.
Another writer can modify the file after the `expectedHash` check.

- {{writeTool}} creates parents and overwrites files.
- {{editTool}} replaces `old_string` with `new_string`. Ambiguous matches
  require `replace_all:true`.
- Both preserve regular-file permissions but replace symlinks.
- {{deleteTool}} removes files or symlinks, never directories.

Inspect after transport failures before retrying: the change may have succeeded.
For native file tools, use the returned `ssh://` root if available. Follow its
transfer prerequisites, use absolute URL paths, and percent-encode reserved
characters within path components.
