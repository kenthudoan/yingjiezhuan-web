# Development rules

Product: Tam Quốc Chí Anh Kiệt Truyện — Vietnamese edition. Frontend first. Preserve original gameplay, 70 campaign battles, save compatibility, original pixel art/music and existing special mode.

- Start from current fork HEAD; keep upstream changes and attribution. No force-push or unrelated refactors.
- Localize presentation via stable semantic IDs and catalogs, never change rules, unit IDs, events, data or saved state for translation.
- Treat unknown Chinese source text as unfinished, not as translated. Audit all surfaces (DOM, canvas, images, accessibility, PWA, desktop, mobile).
- Font selection requires actual cmap coverage, NFC/NFD rendering, baseline and clipping checks. Do not declare fallback rendering full pixel coverage.
- Use locale-aware adaptive layout and verify actual hitboxes/map transforms; no blanket scaling or clipping to hide overflow. Preserve Chinese baseline.
- Tests: typecheck, unit suite, production build, browser screenshots at multiple viewport sizes and end-to-end lifecycle. Report evidence, failures and remaining work explicitly.
- Checkpoints are progress markers, not release acceptance. See docs/vi-foundation.md. Do not publish unverified builds.
