# Stage 7 accessibility report

Date: 2026-12-29. Standard: WCAG 2.2 AA. Size: 1366 x 768, light and dark themes.

## Method
- Automated scan (axe-core) of every main screen, dialog, and both draft modes from setup to results
- Keyboard-only run through a draft
- Window widths from 1024 to 1920

Not done: testing with a real screen reader. Automated scans find only some problems.

## Found and fixed
| Problem | Criterion | Severity |
| --- | --- | --- |
| Keyboard focus was lost after drafting, dismissing, starting or leaving a draft | 2.4.3 Focus order | Critical |
| Draft and Queue buttons were cut off in windows under about 1,300px, including zoomed-in laptops | 1.4.10 Reflow | Major |
| The list of trades could not be scrolled by keyboard | 2.1.1 Keyboard | Major |
| Some button labels did not match their visible text | 2.5.3 Label in name | Minor |
| Game lists had the wrong structure for screen readers | 1.3.1 Info and relationships | Minor |
| Heading levels were skipped in the draft room | 1.3.1 Info and relationships | Minor |
| No skip link, and every screen had the same page title | 2.4.1, 2.4.2 | Minor |
| Every AI pick was announced, even at fast speeds; my turn was not | 4.1.3 Status messages | Minor |

## Contrast
No failures in either theme.

## Open
- Below 860px wide (phones, or a small laptop at 200% zoom) the layout is unfinished.
