---
name: Visual layout evidence
description: Why overflow metrics alone do not establish readable layout.
---
Combine viewport overflow measurements with screenshots and reachable-state coverage when checking text layout.

**Why:** A header can compress text into an unreadable narrow column or overlap actions while the document width still fits perfectly. A passing top-level overflow assertion misses both.

**How to apply:** Inspect representative narrow layouts visually, check overlays after animations settle, and label synthetic-data/browser-emulation evidence separately from live integrations or actual device zoom.