---
type: business-case
title: "Business Case: Export approved hours to payroll"
phase: design
created: "2026-10-02T14:00:00.000Z"
source: skill
skill: business-case
---

# Timeline

| Date | Lead | Description |
| --- | --- | --- |
| 2026-10-02 | Sam | Initial documentation to review. |

# Summary

Office managers at Multi-site customers spend two to four hours every pay period reshaping our generic export for their payroll provider. Payroll pain is the top reason Multi-site accounts gave for leaving for Rotaquill this year, and it drives around 70 support tickets a month.

We will export approved hours in the layouts of the three most requested payroll providers, with overtime and breaks calculated from workspace rules. Customers get a file that imports without edits; we protect our strongest segment and open the path to a paid payroll add-on.

# Stakeholders

| Area | Who |
| --- | --- |
| Product | Sam |
| Engineering | Jo |
| Design | Priya |
| Customer success | Elena |

# Problem Statement

- **User Need:** close a pay period with correct hours in the payroll provider's format, without a spreadsheet step.
- **Product & Company Strategy:** the 2026 bet is to remove the hours lost between the schedule and payroll for Multi-site operators.
- **Support load:** around 70 tickets a month ask how to reshape the export.

# Cost of Inaction

- Multi-site churn to Rotaquill continues; payroll is the top exit reason this year.
- No foundation for a paid payroll add-on.

# Goals

- Office managers export a pay period in their provider's layout in under a minute.
- Overtime, breaks and rounding follow the workspace settings.
- The file imports into the provider without edits.
- Managers preview totals per person before downloading.

# Customer Feedback

| **Rebuilding the export every two weeks** [FB-171](https://tandem.example.com/feedback/FB-171) | "Every pay period I rebuild the file column by column for each site." |
| --- | --- |
| **Overtime calculated twice** [FB-186](https://tandem.example.com/feedback/FB-186) | Payroll recalculates overtime because our export does not apply the rounding rules. |

# Product Requirements

## Identified Use Cases

| Priority | ID | Description |
| --- | --- | --- |
| | UC1 | As an office manager, I want to export approved hours for a pay period in my provider's layout, so that I can import them without edits. |
| | UC2 | As an office manager, I want to preview totals per person and site, so that I can catch mistakes before payroll runs. |
| | UC3 | As an owner, I want the export to apply our overtime and rounding rules, so that pay matches our policy. |
| | UC4 | As an office manager, I want unapproved hours flagged before export, so that nobody is paid for an unapproved shift. |

## User Flows

_To be added during design._

## Wireframing

_To be added during design._

## What is Out of Scope

- Direct API sync with payroll providers.
- Pay rates and gross pay calculation.

# Risks & Open Questions

| Question | Brought by | Answer | Date answered |
| --- | --- | --- | --- |
| Which three providers first? | Jo | The three most used by Multi-site accounts, from the export usage data. | 2026-10-06 |

# Design Specifications

_To be populated by Design._

# Tech Specifications

_To be populated by the Tech Lead._

# Quality Assurance Specifications

_To be populated by QA._

# Resources

- [Opportunity in the roadmap tool](https://tandem.example.com/roadmap/items/RM-19)
- Related tickets: TND-418, TND-421
