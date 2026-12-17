# Axis UI style guide

Axis is the AUI Robotics Club workspace. Use an editorial hierarchy for page titles and compact, predictable layouts for daily work. The charcoal desktop rail anchors the workspace. The main canvas uses quieter surfaces, rounded cards and grouped actions. Give urgent work a clear label and keep routine information visually quiet.

## Foundations

- Use [Radix Themes](https://www.radix-ui.com/themes/docs/components) through the Axis components in `src/components/ui/`. Shared theme and component styles live in `src/style.css`. Keep layout and business rules in the feature. Use native landmarks, headings, lists, labels and form semantics.
- Use the approved Pure Black `#000000`, Dark Charcoal `#222222`, Medium Grey `#888888`, Light Grey `#E5E5E5` and Pure White `#FFFFFF`. Aim for the club’s 40 · 30 · 15 · 10 · 5 balance across the system while preserving contrast. Use transparent neutral overlays for subtle separators, hover states and elevation.
- In light mode, use Light Grey for the workspace, White for raised surfaces and Charcoal for text. In dark mode, use Black for the workspace, Charcoal for raised surfaces and White for text. Use Medium Grey for secondary marks where it passes contrast. Follow the system preference by default and honor the explicit preference in Settings.
- Fire Engine Red `#CE2029` is the only chromatic accent. Limit it to at most 5% of any viewport. Use it for small navigation and identity marks and for Urgent and overdue indicators with a written label. Keep errors, focus rings, primary actions and other statuses neutral.
- Use the official unmodified full horizontal lockup. Use black artwork on White or Light Grey and pure-white artwork on Black or Charcoal. Preserve proportions, at least 160 px visible width and at least 2X clear space on all sides, measured from the artwork using the vertical stem of the I as X. Show the club name in ordinary text where the lockup cannot fit. Use the approved stacked artwork for app tiles and favicon treatments. See the [Axis brand checklist](BRAND.md) and [logotype guidelines](https://auirobotics.com/brand/kit/aui-robotics-club-logotype-guidelines-v1.1.pdf).
- Use self-hosted Montserrat 400/500/600 for titles and figures and DM Sans 400/500/600 for prose, labels and data. Use one `h1` per screen, sentence case for controls and tabular numerals for metrics.
- Use a 4 px spacing scale with 4, 8, 12, 16, 20, 24, 32, 40 and 48 px steps. Use 8 px radii for controls, 12 px for nested cards and 16 px for panels and dialogs. Reserve pill shapes for short badges. Use quiet separators and reserve stronger shadows for floating content.

## Components

| Component | Usage |
| --- | --- |
| `Button` and `ButtonLink` | Use a solid neutral button for the primary action, outline for secondary actions and ghost for navigation utilities. Use a button for an action and a link for a destination. Explicitly mark non-submit actions inside forms. Give icon-only buttons an accessible name. Use the loading state for in-flight primary actions and continue showing a meaningful label. |
| `Input` and `FileInput` | Use shared inputs for email, number, date, time and search. Use the shared Choose file button and filename feedback for uploads. Preserve the browser’s keyboard, validation, autocomplete and system pickers. |
| `Select` and `SelectOption` | Use the Radix select for a single choice. Include an explicit prompt when selection is required and there is no sensible default. Preserve value, validation and FormData behavior. |
| `MultiSelect` | Use a labelled checkbox group when several choices are allowed. Keep choices visible and individually selectable by touch or keyboard. |
| `Textarea` | Use for longer content. Allow vertical resizing and keep length limits visible when needed. |
| `Checkbox` and `Fieldset` | Use the Radix checkbox for independent options. Associate the label with the checkbox and use a fieldset and legend for related choices. Preserve native required and checked state. |
| `Badge` | Use for short status, priority and category labels. Use neutral badges by default. Keep the urgent marker paired with `Urgent` or an explicit overdue label. Badges are static. |
| `Card` | Use for a task, project, metric or named content section. Use a heading when it groups content and keep interactive actions inside the card. Preserve the appropriate article, section, list item or form semantics. |
| `Dialog` | Use for short, focused decisions that need modal attention. Provide a title, a description where useful, and a visible cancel or close action. Keep focus inside while open and return it to the trigger on close. |
| `Tabs` and `Subnav` | Use tabs for panels in the same page and link-based subnav for route or URL changes. Keep native link navigation and mark the current route. Wrap at narrow widths. |
| `Table` | Use for relationships that need column alignment. Include a caption, scoped column or row headers and text labels for state. Allow horizontal scrolling within the component on small screens. |
| `Alert` | Use for a result, error or status that needs attention. Pair state with clear text and offer a retry when available. Use `alert` for newly surfaced errors and `status` for loading or non-urgent feedback. |
| `EmptyState` | State what is missing in one sentence. Include a single next action when one exists. |
| `FormField` | Use a persistent, programmatically associated label. Keep hints and validation in the field group, connect them with `aria-describedby` and set `aria-invalid` for a field error. Keep form-level failures in an alert. |
| `Shell`, `Navigation` and `PageHeader` | Use the rail on desktop and bottom navigation with a More menu on mobile. Keep one main landmark and a keyboard-accessible skip link. Place page actions with the title and allow them to wrap. |
| `Disclosure` and `Progress` | Use the shared disclosure button for optional inline work. Indicate expanded state with a chevron and `aria-expanded`. Give progress an accessible name and provide its value in adjacent text. |

## States and accessibility

- Default controls have visible boundaries or readable labels. On hover, change the neutral surface or underline a link. Use a persistent highlight with `aria-current` or `aria-pressed` for current links and toggles.
- Use a 2 px offset focus outline. Use Charcoal on light surfaces and White on dark surfaces. Keep focus visible while scrolling and away from fixed navigation.
- Use native disabled semantics. Keep the label legible and explain prerequisites nearby when a disabled action alone would be ambiguous. For loading, prevent duplicate submission and expose status text. Keep any motion optional with `prefers-reduced-motion`.
- Use plain text for errors and recovery instructions. Preserve meaningful labels while validation is displayed. Never encode state through color alone.
- Aim for 44 px high controls and mobile navigation targets. Keep visible labels, table content and actions usable at 320 px and at zoom. Allow wide boards and tables to scroll in their own region.
- Keep board views and filters close to the lanes. When filters are collapsed, show the active values and a clear action. Keep a keyboard-accessible alternative to dragging and preserve the originating board view when returning from a card.
- On wide comparison tables, retain the row label in view while users scroll through values. Pair horizontal scrolling with a visible cue on narrow screens.
- Use WCAG 2.2 AA as the baseline. Check keyboard order, modal focus and return, reduced motion, reflow, text contrast of at least 4.5:1 for normal text, and at least 3:1 for large text and essential control boundaries. Review populated, empty, loading, error, focus and disabled states in both themes.
