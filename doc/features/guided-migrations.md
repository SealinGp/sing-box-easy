# Guided migrations

Open **Configuration → Compatibility**. Choose a preview version to compare
the saved file with a reviewed release. The installed executable determines
which changes can be validated and saved. Previewing a beta does not switch
the executable or grant it write access.

1. **Potential blockers** includes risks for the installed core, known running
   version and selected preview. **Guided fixes** narrows the list to findings
   with a migration workflow. Other findings include manual steps.
2. Expand a finding. Select **Edit JSON** beside a location to reveal that field.
   The editor checks the response revision against the original finding. It
   leaves an existing draft intact. Recheck compatibility if the revision changed.
3. Choose a cache policy if prompted. **Validate and preview** shows the exact
   fields and the installed version used for the check. Changing the policy
   invalidates the preview.
4. **Back up and save** requires administrator access. The panel verifies the
   backup before replacing the saved file. A pending activation must be resolved
   before saving another guided change. A normal service restart can supersede
   the previous activation. Refresh and validate a new preview in that case.
5. **Restart and verify** can interrupt connections. Inspect the resulting
   status, then check DNS, routing and logs. The history link opens the backup
   against the current editor. If a different process takes ownership, inspect
   the active service and saved file before attempting manual recovery.

## Supported changes

| Finding | Proposed change |
| --- | --- |
| Remote downloads | [Choose an explicit HTTP client](remote-download-migration.md) and inspect shared defaults. |
| Independent DNS cache | Remove the obsolete switch. Check that caching remains isolated by transport. |
| Rejected DNS response cache | Remove the old setting and timeout. Preserve the current full-cache policy or explicitly enable full DNS persistence. Existing explicit disabling requires manual review. |
| Routing fallback delay | Convert integer nanoseconds to duration text when supported. Older numeric-only builds can preview a reverse conversion. |

If the current file fails validation, the assistant can show a valid replacement
without issuing a save token. Automatic recovery would require launching the
rejected file. Use the field links and validate the complete document after
repairing it. Rule ordering, resolver selection and other changes that require
operator judgment remain manual.
