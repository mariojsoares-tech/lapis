---
type: design-task
title: "Design the pay period export flow"
phase: design
created: "2026-10-08T11:15:00.000Z"
source: skill
skill: design-task-writer
url: "https://tandem.example.com/tracker/browse/DSN-88"
---

# Design the pay period export flow

## 🏆 Goal

Let an office manager export a pay period in their payroll provider's layout and trust the file before downloading it.

## 😀 Problem Statement

Office managers at Multi-site customers rebuild our generic export by hand every pay period and recheck overtime in a spreadsheet. Around 70 support tickets a month ask how to reshape it.

## 💰 Opportunity

Payroll pain is the top exit reason for Multi-site accounts this year. A clean export protects that segment and is the first step to a paid payroll add-on.

## 👤 Persona / ICP

Office managers closing payroll for Multi-site operators; Single-site owners who run payroll themselves.

## ✅ Product Specs

**Mandatory:**
- Pick a pay period; default to the last closed one.
- Pick a provider layout or the generic CSV; remember the last choice per workspace.
- Preview totals per person and per site before download.
- Flag unapproved hours and block export until they are resolved or excluded.

**Optional:**
- Email the file to a payroll contact.

## ✅ Product Management events to track

- payroll_export_started: properties: layout, sites_count
- payroll_export_downloaded: properties: layout, rows, unapproved_excluded

## ✅ Tech Specs

Uses the existing export service; layouts are templates on top of it. Rounding comes from workspace settings.

## 🚚 Deliverables

Ready for dev **screens for the Web App:**

- TL, PM, QA and Design have reviewed the designs, and questions and comments are addressed
- Accessibility notes: contrast, headings, focus order

## 🛑 Out of scope

Direct API sync, pay rates, and mobile screens.
