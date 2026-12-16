# Create a temporary workspace

Use {{scratchTool}} for temporary files, not sandboxing or durable storage.
Only jobs need the helper.

1. Name the workspace in {{createWorkspace}}. Omit `target` locally or pass a
   saved SSH connection ID. Save the target, ID, `cwd`, and file-tool paths.
2. Write under `cwd` with native tools locally or remote tools over SSH.
   Combine the returned run arguments with your `command` or `script`.
3. After interruption, use `list` or {{inspectWorkspace}} before retrying:
   the operation may have completed. Inspection returns paths and metadata.
4. Wait for or stop jobs using the workspace. Copy needed outputs elsewhere.
   Call {{removeWorkspace}} on the same target. Removal deletes files, not
   processes.

Replace `WORKSPACE_ID` with the saved ID for inspection and removal.
