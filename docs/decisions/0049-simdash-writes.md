# 0049 — Saving a change from `simdash`

**Context.** A run can change several files while the editor is open. The browser has an undo history and a record of unfinished saves (0044); a short-lived command has neither. Import followed by export can also reformat files the user never edited.

**Decision.** Validate the whole batch in memory. Compare the editor's outputs before and after, including its own file (0045), and share its file order. For an existing archive, apply only that difference to the original members. Replacing the whole archive requires backing up the whole archive. For a folder, keep just the originals being replaced or removed and list additions for manual restoration. Keep twenty runs in user data, outside the dashboard. Never recursively remove a backup directory; prune only matching, checksum-verified files.

Stage beside the target, reread the dashboard after staging and check each target again immediately before publication. Replace by rename, create by exclusive hard link, remove case aliases before installing the new spelling. On failure undo completed writes in reverse, checking that the version being undone is still ours. The open editor treats loading the disk version as an undo step (0007).

**Limits.** Per-file publication is atomic, not a transaction across a folder. A crash or failed rollback can require the backup. Node cannot make the final check and rename or unlink indivisible, or protect against hostile directory swaps between system calls. New files require a filesystem supporting hard links.

**Rejected.** Times and sizes can miss edits. Replacing a whole directory would disturb open handles and risk losing unrelated files. A lock file would not stop other programs. A backup inside the dashboard could be imported or lost with it.
