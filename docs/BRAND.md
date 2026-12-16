# Axis brand compliance

Review basis is §14 of the [approved specification](SPEC.md) and the [official Club guidelines](https://auirobotics.com/brand/kit/aui-robotics-club-logotype-guidelines-v1.1.pdf).

| §14 check | Status and evidence |
|---|---|
| Fixed full artwork with “Robotics Club” | Pass for checked views. The sign-in page, app shell and PDF source use the original horizontal PNGs. |
| Approved neutral logo treatments | Pass for checked views. The black lockup appears on white and the pure-white lockup on charcoal or black. No gray variant is in use. |
| Approved red logo treatments | Pass. The app uses the neutral artwork throughout. |
| 2X clear space, minimum size, native proportions | Partial. Native proportions are retained and the 320 px mobile header displays the club name as text. The complete 2X artwork measurement across layouts is open. |
| Stacked favicon, app and PWA tiles | Open. The existing official 180 px Apple touch icon is copied unchanged. A larger approved stacked master, OS masking and browser-scale approval are still needed. |
| Neutral palette, including both themes | Pass for tested dashboard and task list. The five neutral values are defined in the shared stylesheet. The 40/30/15/10/5 visual balance across the entire product is open. |
| Fire Engine Red ≤5% of each screen | Partial. Exact `#CE2029` pixels were 0.010% on the 1440 px dashboard in each theme and 0.133% on the 390 px light sign-in screen. The full route and interaction-state sweep is open. |
| Status communicated with words and neutral marks | Partial. The checked dashboard and task list use text for priority and date. Full route and component-state review is open. |
| Montserrat and DM Sans with licenses | Pass for local assets and checked web views. The six required font weights and OFL licenses are bundled. Both one-page synthetic PDF variants were rendered and checked. Long-label and script-fallback checks are open. |
| Contrast, focus, alternative text and reduced motion | Partial. Keyboard focus moved from email to request link on the 390 px sign-in screen. The app uses static, unobscured focus styles and no animation. Screen-reader, zoom, print and complete route-level WCAG checks are open. Poppler layout review passed for the one-page synthetic reports without photos. |

On 16 December 2026, Codex checked the sign-in at 390 px and the dashboard and task list at 320, 390, 768 and 1440 px in Chromium. The authenticated routes used synthetic API responses. There was no horizontal page overflow at the checked widths. The separate dashboard design reference was unavailable. No approval is recorded for unchecked release rows.

## Checklist at this checkpoint

- [x] Use the official full lockup with its original artwork.
- [x] Use the approved neutral logo variants on their designated surfaces.
- [x] Preserve the approved treatment for red variants by using neutral logos.
- [ ] Measure 2X clear space and minimum visible dimensions in every layout.
- [ ] Verify the approved large stacked icon master and browser and OS rendering.
- [ ] Check the full neutral balance across all routes and both themes.
- [ ] Verify the red area cap across all routes and interactive states.
- [ ] Verify status labels, urgency and focus across every route.
- [x] Bundle the six specified Montserrat and DM Sans font files and licenses.
- [ ] Complete contrast, assistive technology, zoom, sponsor, PDF and print checks.
