---
name: Visual layout evidence
description: Why overflow metrics alone do not establish readable layout.
---
Combine viewport overflow measurements with screenshots and reachable-state coverage when checking text layout.

**Why:** A header can compress text into an unreadable narrow column or overlap actions while the document width still fits perfectly. A passing top-level overflow assertion misses both.

**How to apply:** Inspect representative narrow layouts visually, check overlays after animations settle, and label synthetic-data/browser-emulation evidence separately from live integrations or actual device zoom.

For headed Chromium native-zoom evidence, use an un-emulated viewport and verify both the DPR ratio and CSS-width ratio while keeping the outer window unchanged. Capture with CDP `Page.captureScreenshot` without a clip.

**Why:** Playwright's default screenshot at native 200% zoom with a null viewport produced cropped or blank images despite valid DOM geometry. Direct un-clipped browser captures showed the actual layout.

**How to apply:** Do not interpret those blank captures as application failures or rely on DOM bounds alone; inspect the un-clipped screenshots.