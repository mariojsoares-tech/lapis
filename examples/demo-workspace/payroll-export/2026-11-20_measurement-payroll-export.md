---
type: measurement
title: "Export approved hours to payroll: measurement plan"
phase: measurement
created: "2026-11-20T10:30:00.000Z"
source: skill
skill: measure
---

**What success means here:** removing a manual step every pay period for Multi-site customers, not driving new signups.

**Adoption · workspaces that export**
Share of workspaces that export hours each month using a provider layout.
- **Why it matters:** the opportunity is about existing customers who already export; they should move to the new layouts.
- **How:** unique workspaces with payroll_export_downloaded where layout is not generic, divided by workspaces that exported at all, in PostHog.
- **Target:** 60% of exporting Multi-site workspaces within two pay periods of launch, because the pilot customers all switched in their first period.

**Quality · files that import cleanly**
Exports that are not re-exported for the same period within 24 hours.
- **Why it matters:** a second export of the same period is the best signal that the first file was wrong.
- **How:** count of payroll_export_downloaded per workspace and period in PostHog.
- **Target:** fewer than 10% of periods re-exported; month 1 sets the baseline for the generic CSV.

**Outcome · support load**
Monthly support tickets tagged payroll export.
- **Why it matters:** around 70 tickets a month today are about reshaping the export.
- **How:** support system tag, reviewed monthly with Elena.
- **Target:** below 30 a month by the second month after launch.

**✗ Deliberately not measuring**
Total exports, page views of the export screen. **Why not:** both rise with any change to the screen and say nothing about whether payroll got easier.
