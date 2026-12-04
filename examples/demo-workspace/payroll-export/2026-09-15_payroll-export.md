---
type: opportunity
title: "Export approved hours to payroll"
phase: opportunity
created: "2026-09-15T10:00:00.000Z"
source: skill
skill: opportunity-writer
product: "Integrations"
ice:
  business: 4
  users: 3
  effort: 3
  confidence: 4
  time: 3
---

**What Job-to-be-done has been identified?**
*"When I am closing a pay period, I want to send approved hours to our payroll provider in the format it expects, so that I pay people correctly without retyping the schedule."*

**Who is affected?**
- Every workspace that runs payroll from Tandem hours: 41% of workspaces export hours at least once a month today, using a generic CSV that needs manual rework.
- Most affected: Multi-site operators, who close payroll for several locations at once and rebuild the file per site.
- Multi-site view: the person closing payroll is often an office manager, not a site manager. They spend two to four hours per pay period reshaping the export and checking overtime by hand.
- Evidence mix: 4 of 6 feedback items and most payroll tickets come from Multi-site.

**Expected Impact for Users (what does success look like?)**
- An office manager for a five-site restaurant group picks the pay period, chooses their provider's layout and downloads one file that imports without edits.
- Overtime and breaks are already calculated with the workspace's rounding rules, so nobody recalculates in a spreadsheet.
- Single-site owners get the same file in two clicks instead of copying hours from the schedule.

**Impact Score for Users explained**
3. Users can do this today, but only with a cumbersome manual step every pay period.

**Expected Impact for Business (what does success look like?)**
- **Multi-site retention:** payroll pain is the top reason given by Multi-site accounts that left for Rotaquill this year.
- **Expansion:** payroll layouts are the first step toward a paid payroll add-on.
- **Less recurring inbound (trailing benefit):** around 70 support tickets a month are about reshaping the export.

**Impact Score for Business explained**
4. Major churn risk in our strongest segment and the foundation for a paid add-on.

**We'd know it worked if…**
The share of exports opened in a spreadsheet and re-uploaded falls, and payroll tickets drop below 30 a month.

**Confidence Score explained**
4. Ticket volume, churn interviews and export usage data all point the same way; Rotaquill has had provider layouts for years.

**Effort Score explained**
3. Integrations team builds layouts for the three most requested providers on top of the existing export; design for the period picker and preview.

*Assumed scope: CSV exports in three provider layouts plus an improved generic CSV, using workspace rounding rules. Direct API sync with payroll providers is out.*

**Timing. Why now?**
Churn to Rotaquill over payroll is happening now, and year-end payroll is the heaviest period of the year for our customers.

**Time Criticality Score explained**
3. Each pay period without it costs real hours for customers and a measurable share of Multi-site churn.
