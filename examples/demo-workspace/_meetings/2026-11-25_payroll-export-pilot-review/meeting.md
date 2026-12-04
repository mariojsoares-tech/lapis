---
type: meeting
title: "Payroll export pilot review"
phase: other
created: "2026-11-25T16:00:00.000Z"
date: "2026-11-25"
source: skill
skill: meeting
participants:
  - Sam
  - Jo
  - Elena
opportunities:
  - payroll-export
---

# Payroll export pilot review

Date: 2026-11-25

## Summary

First check-in on the payroll export pilot with six Multi-site customers. Five of six imported their first file without edits. The sixth found overtime off by a few minutes per shift: the export rounded with the payroll provider's default instead of the workspace setting. Jo has a fix in review. Elena reported that two pilot customers want to change column order, which the provider layouts do not allow yet.

## Decisions

1. Keep the pilot to the six current customers until the overtime rounding fix ships.
2. Rounding always follows the workspace setting, never the payroll provider default.

## Next steps

- [ ] **Sam** -- Send the CSV column mapping to the six pilot customers <!-- task: 2026-11-25_1610_send-the-csv-column-mapping-to -->
- [ ] **Jo** -- Ship the rounding fix and re-run the pilot customers' last export
- [x] **Elena** -- List which payroll provider each pilot customer uses
