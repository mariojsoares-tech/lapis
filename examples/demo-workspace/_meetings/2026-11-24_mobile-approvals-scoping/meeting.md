---
type: meeting
title: "Mobile approvals scoping"
phase: other
created: "2026-11-24T15:30:00.000Z"
date: "2026-11-24"
source: skill
skill: meeting
participants:
  - Sam
  - Priya
  - Marcus
  - Elena
opportunities:
  - manager-mobile-approvals
---

# Mobile approvals scoping

Date: 2026-11-24

## Summary

We cut the scope of mobile approvals for the first release. Marcus walked through the approvals API: time-off and swap requests are ready to call from mobile, timesheet edits are not, because they depend on payroll rounding rules that only run on the web. Elena shared that the two Multi-site renewals asking for this only mention time off and swaps. Priya showed early sketches with cover impact above the approve button, and the group agreed it is the part worth getting right.

## Decisions

1. Version one covers time-off and shift swap approvals only; timesheet edits stay on the Web App.
2. Managers get one push notification per request, held overnight after 8 pm and delivered at 7 am.

## Next steps

- [ ] **Priya** -- Turn the sketches into a clickable prototype for the next design review
- [ ] **Marcus** -- Estimate push notification work for iOS and Android
- [ ] **Elena** -- Ask Northside Bakery Group to test the prototype with two site managers
