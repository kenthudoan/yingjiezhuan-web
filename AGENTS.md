# Development rules

Product: Tam Quốc Chí Anh Kiệt Truyện — Vietnamese edition. Frontend first. Preserve original gameplay, 70 campaign battles, save compatibility, original pixel art/music and existing special mode.

- Start from current fork HEAD; keep upstream changes and attribution. No force-push or unrelated refactors.
- Localize presentation via stable semantic IDs and catalogs, never change rules, unit IDs, events, data or saved state for translation.
- Treat unknown Chinese source text as unfinished, not as translated. Audit all surfaces (DOM, canvas, images, accessibility, PWA, desktop, mobile).
- Font selection requires actual cmap coverage, NFC/NFD rendering, baseline and clipping checks. Do not declare fallback rendering full pixel coverage.
- Use locale-aware adaptive layout and verify actual hitboxes/map transforms; no blanket scaling or clipping to hide overflow. Preserve Chinese baseline.
- Tests: typecheck, unit suite, production build, browser screenshots at multiple viewport sizes and end-to-end lifecycle. Report evidence, failures and remaining work explicitly.
- Checkpoints are progress markers, not release acceptance. See docs/vi-foundation.md. Do not publish unverified builds.

## Vietnamese game-language and product UX

- Product readability and real interactions take priority over translation counts. Translate the function and context of a command, not each Chinese word mechanically. Keep tactical terminology and established Hán-Việt names consistent; do not replace a term purely to increase the amount of Vietnamese text.
- Compact commands, clear state labels, useful hierarchy: show essential decision information at the point of action. Place optional explanation in existing contextual surfaces; do not add extra clicks, panels or repeated prose merely to accommodate translations. Never cut meaningful text or remove gameplay information to pass layout checks.
- Preserve the original visual identity, assets, animation, sound and rules. Verify layout, hit testing, focus, navigation and reading order with actual gameplay and both touch orientations. A visible button that is covered or cannot be tapped is a product defect regardless of translation coverage.
- Zero Chinese leakage and regression checks are necessary release gates, not proof of quality. Evaluate actual screenshots and player flows; clearly distinguish implementation from verified acceptance.

## Whole-product localization acceptance

- Audit user-visible literals and generated templates at their actual rendering boundaries, including rare errors, confirmation prompts, campaign history, native-bridge messages, accessibility, combat log, forecast and canvas labels. A translated narrative inventory or successful click is not enough.
- Unresolved original text must remain observable and fail acceptance; do not hide it, globally replace characters, or label an incomplete build fully Vietnamese. Report scope, exclusions and actual test evidence.
- Keep the existing Web baseline controls and gameplay. No unsolicited navigation buttons, dialogs or interaction redesign for localization. Native OS dialogs, packaged metadata and artwork require separate platform/visual acceptance.

## Native visual control contract
- Added controls are optional product improvements, not a requirement in themselves. Keep them only when they demonstrably improve the player's interaction; remove low-value clutter rather than compressing or hiding original gameplay information. The removed camp jump bar stays removed unless the owner approves restoring it.
- Reuse the native .btn skin, panel palette, background and interaction states. Preserve both original Web surface roles: repeated blue texture for ordinary panels and the exact translucent card over the title artwork for the briefing/deployment/result cards when rendered on the scroll screen. Do not treat a missing texture as an acceptable alternative on ordinary panels. Compact secondary actions share the vi-aux-action role; preserve intrinsic short-label widths and readable Vietnamese typography. Separate a 44 CSS-pixel touch target from the surrounding text layout, never let a tall control create empty lines in adjacent identity fields. Native select/disclosure semantics remain intact.
- Verify added controls in actual Desktop, touch portrait and landscape gameplay using rendered font/palette/texture, line rectangles, viewport/parent bounds, hit testing, selected/disabled states and state-preserving interactions. Screenshot review remains a separate product acceptance gate. Do not call a control complete just because its click handler passes.

## Owner-approved CP17E information-completeness baseline
- Owner accepted the current CP17E control sizes, style and UX. Preserve those metrics and the approved officer Details dialog; do not resume speculative shrinking/redesign. Keep the three removed camp shortcuts removed.
- Prioritize completeness and accuracy of information: actual labels, values, gauge fill, warnings, original item/equipment/strategy notes, passive skill identities and readable descriptions. Audit real text line rectangles and the reachable scroll range, not only outer card bounds or string existence.
- Preserve intentional mode-specific presentation from the Web baseline: normal mode has the HUD HP gauge, special mode shows unit HP on the battlefield and retains its complete numeric HUD HP value. Do not conflate this design choice with a missing bar bug.
