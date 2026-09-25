# Desktop browser zoom qualification

## Scope and method — 2026-09-25

The user explicitly clarified that LocalForge development takes place on a computer using models running on that computer. Generated apps may still be used on phones. Phone/Safari keyboard, touch scrolling and safe-area checks are therefore outside this desktop-builder qualification, not outside the requirements of phone-targeted generated apps. No native phone or generated-app mobile result is claimed.

Executed `node scripts/quality-ui-layout.mjs desktop-zoom` against the running development workflow. This reuses the existing intercepted visual fixture: synthetic GET responses, denied API mutations, blocked external requests. It is not a live provider or generated-app end-to-end test.

The browser was **headed Linux Chromium**, using the X11 display, with Playwright viewport emulation disabled. X11 Ctrl+0 followed by five Ctrl+plus inputs changed the browser's native zoom to 200%. No CSS zoom, device-scale override or CDP page scale was used. Assertions verified:

- Fixed outer browser width: 1440.
- Content width: 1432 CSS px at 100%, 716 CSS px at 200%.
- Device pixel ratio: 1 at 100%, 2 at 200%.
- Zoomed content height: 454 CSS px.

Screenshots use un-clipped CDP captures because the default Playwright screenshot produced cropped/blank captures under native zoom. This capture correction is not an application fix.

## Results

The final pass recorded **18 states**, with no document-width or dialog-bounds assertion failures:

| Surface | Evidence |
| --- | --- |
| Home | Long synthetic project card and home controls rendered at 200%. |
| Workspace | Project header and disconnected chat state readable; compact navigation used naturally at the reduced CSS width. This is desktop browser zoom, not a simulated phone. |
| Build with Agent | Dialog title, fields, Cancel and disabled Launch action visible. Cancel clicked successfully; no launch attempted. |
| Settings | All six advanced-level tabs opened. Real mouse-wheel events scrolled content; Connection's bottom save controls are visible in the scrolled screenshot. Short tabs do not necessarily need scrolling. |
| Single-file preview | Header and action row readable after fix; generated iframe execution is not qualified by this inert fixture. |
| Export | All three format choices and Close visible; Close clicked successfully. No export performed. |
| Multi-file preview | Header, action row, file list and long selected path readable after fix. Filename ellipsis is intentional; full selected path wraps above code. |

**Concrete correction:** Both preview headers allowed their title flex item to shrink almost to zero beside the action group at the 200% CSS width. Long names then wrapped one character per line. A 20rem flex basis now causes the action group to wrap instead of crushing the title. Colors, typography and controls were not redesigned. The fixture now asserts minimum heading width and a bounded heading height, because document overflow alone missed this defect.

Evidence: `evidence/desktop-zoom.json` contains baseline/zoom geometry, per-state measurements, scroll positions and screenshot filenames. `evidence/desktop-zoom-*.jpg` contains the final browser captures. Representative home/workspace/dialog/settings/preview captures were visually inspected, including both corrected preview headers. A normal-zoom Settings app-preview screenshot also rendered after workflow restart. Workflow startup succeeded; existing Tailwind/PostCSS warnings remain.

## Boundaries

This qualifies the named synthetic states at actual Linux Chromium 200% browser zoom, not every browser, OS, display size, theme or populated state. It does not prove macOS Safari, Windows browser behavior, OS text-only enlargement, screen-reader accessibility, successful builds, or provider-backed actions. The populated/error-heavy qualification is separate. No application data or settings were saved by the fixture.

Repeat requires the running app on port 5000, installed Chromium and `xdotool`, and an X11 display. Do not run concurrently with another user or test interacting with that display: native zoom key events target the foreground browser. The runner resets zoom to 100% and closes the page when its state checks finish.