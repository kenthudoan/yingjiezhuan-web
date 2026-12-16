# Vietnamese edition — CP01 foundation

Baseline: `6bf8a7468ea2608c243d7932f3abd96032b43781` (fork of Attiv/yingjiezhuan-web). The original assets, rules, 70 battle definitions and save format remain authoritative. No backend or new gameplay rules.

## Implemented
- Locale persistence and cycling zh-CN → zh-TW → vi-VN → zh-CN using existing yjz.script; Vietnamese explicitly marked Beta, unknown prose falls back to source.
- Semantic UI dictionary, ID-based Vietnamese data overlay, transitional exact-match legacy DOM/canvas bridge. No global substring replacement and no changes to game.json or saves.
- 149 UI keys; 129 officer, 63 item, 37 strategy, 19 class, 20 terrain, 70 battle, 189 speaker labels. Hán-Việt terminology is a first-pass editorial translation, not approved final localization.
- Fixed stale MutationObserver cache on real in-place text/ARIA updates. Original Chinese remains available without reverse translation.
- Locale-specific VT323 (SIL OFL) from https://github.com/google/fonts/tree/main/ofl/vt323; source Git blob afa69098f15bf64849d397f133d9467486904053, 153116 bytes; direct sfnt cmap audit 146/146 NFC Vietnamese characters, all required NFD codepoints present. Visual shaping, spacing and baseline still require rendered acceptance. CI fontTools audit of the original Fusion Pixel WOFF2 also confirms 146/146 precomposed NFC letters, but lacks eight combining codepoints (U+0300, U+0301, U+0302, U+0303, U+0306, U+0309, U+031B, U+0323). VT323 contains the full tested NFC and NFD inventory.
- Vietnamese-only font and adaptive CSS; existing map scale, anchors, mobile and scene retained. Desktop battle uses a larger 768×540 logical minimum and 300px side panel; touch compact side panel 284px. Chinese layout stays on original baseline.
- Unit tests and exact font audit. Run npm ci, npm run typecheck, npm test, npm run build and python tools/audit-font.py (fonttools/brotli), then browser checks.

## Not complete / release gates
1. Full story translation keyed by campaign/scene/step and event identity, preserving branching, names and placeholders. No automatic substring translation of dialogues.
2. Remaining UI/ARIA, combat report templates, save dialog, trainer, passive skills, independent stories, artwork-baked lettering and OS metadata.
3. Measure real rendered glyphs, line boxes, control size (44 CSS px touch), overflow, scrolling and focus on desktop/phone portrait/landscape. Verify title → story → camp → formation → battle → result → save/load, original Chinese regression, Windows/Android/macOS packages. No production acceptance until these pass.
4. Review terminology against original context and establish complete translation coverage before making vi-VN default.
5. Upstream uses root-relative assets and Pages workflow; project-subpath deployment requires separate verified base-path work. No production deployment in CP01.

Copyright: original game art/music/script belong to Koei and relevant rights holders; preserve upstream notices and non-commercial research scope. Fork has no general source license identified.

## CP02 — opening narrative and formation
- 89 scoped original-source guarded text records: opening narration and dialogue through first battle, first room talks, first battle scenes, two post-battle lines. Other campaign prose remains source fallback.
- Verified baseline game.json contains 8699 main steps and 612 scene scripts; README's earlier totals are not current source counts.
- Translated all chapter names/subtitles, opening preparation and battle brief vocabulary. Deployment cells use numeric badges with the full names in the queue and title, so tile hitboxes stay at original coordinates.
- Added a coverage audit `node tools/audit-localization.mjs`. Browser and packaging validation remain release gates.

## CP03 — automated acceptance
- CI audits actual font files, inventory, typecheck, unit tests, production build and real browser interaction. First run 49379000749 passed font and inventory gates, then exposed a duplicate Locale import; corrected via GameLocale alias.
- Exact initial coverage: 60/3052 main text steps, 20/4350 scene text steps and 9 room records. A complete campaign remains a release gate.

## CP04 — prologue, chapter-one route decision and tactical glossary
- Preserved verified baseline 473801198b27c29caa62d0048d25c835c1b4d188; workflow 49379411575 passed typecheck, all 35 unit test files, build and original/VI real-browser title/first-battle checks.
- 133 new guarded story records: Hổ Lao Quan, dissolution of alliance, chapter one to Quảng Xuyên/Tín Đô decision, free-room talks and original duel scenes. All say/text steps in main campaign indices 0–497 now have guarded records. Chapter headers use the separate UI catalog. No branching/flags/rewards changed.
- All 70 original battle objectives (61 distinct texts) translated, including literal ambiguous original goals. Additional original battle-unit identities translated using composite keys; no changes to unit identity or rules.
- Known limitation: other campaign steps/scenes, guide templates and auxiliary UI still require translation and rendered acceptance. Vietnamese remains Beta.

## CP05 — dynamic combat, inventory, skills and save UI
- Added contextual, anchored formatting of canonical report/forecast messages and dynamic save, guide and item-effect strings. Canonical saved reports, rules and save schema are unchanged. Unknown text remains original; only recognized runtime grammars are formatted.
- Added all 15 passive-skill names and source-guarded descriptions (including actual numeric balance values) without modifying skill mechanics.
- UI dictionary now has 353 entries. Extended save/backup, battle guide, combat preview, skill ledger, training and item text.
- Vietnamese dialogue scrolls a page before advancing when long text is clipped, includes a visible Continue control, and keeps choices and source order. Added adaptive save, inventory and skill panel styles. No source assets/rules modified.
- New unit coverage checks source strings, numeric forecasts, item effects, report text and save slot presentation.

## CP06 — actual screenshot review and layout corrections
- Downloaded and inspected baseline run 49379411575 artifact 16803776618: observed cramped status and unit pane, Chinese disabled-reason pseudo-element, clipped minimap bottom and deployment auto-focus scroll. Corrected locale-specific geometry and reason attribute translation.
- Vietnamese desktop tactical layout uses 800×560 logical minimum, 320px sidebar and 116px report/minimap band. Management screens use a separate 864×600 desktop logical minimum with independent camp content scrolling, fixed footer and preserved deployment hitboxes. Existing Chinese and mobile scale profiles remain authoritative.
- Added browser acceptance for readable status/inspector allocation, minimap geometry, camp content and footer, disabled reasons, report and real save/load. Initial CP05 unit run 49381500234 found conflicting stat terminology (Tấn công vs Công); fixed formatter priority rather than weakening assertion. CP06 must pass CI before acceptance.

## CP07A — Giới Kiều narrative and original branches
- 228 new source-guarded records (450 total) cover campaign main steps 498–767, all text-bearing battle scenes in the original c1_s0 group, two route options and both free-room preparations. No source campaign, choices, variables, rewards or mechanics modified.
- Added place/announcement terminology, including source typo in the 200-gold caption. Full chapter-one translation remains in progress.

## CP07B — Bắc Hải / Từ Châu narrative and peace-or-battle decision
- 236 new guarded records (686 total). All main say/text steps in 768–1204, all original c1_s1 battle scene text, free-room talks and both peace/fight prompts are localized. Route flags and rewards remain native. Room option prompts now resolve by the actual option index; previous room prompts retain next:prompt identity.

## CP07C — original bandit routes, Lü Bu and Huainan
- 257 new guarded records (943 total); all main say/text steps in 1205–1765, all text-bearing original c1_s2 battle scenes, all inspected c1_s2 room talks, and four campaign options. Recruitment, rewards, quests, movement, battle triggers and flags remain native.

## CP07D — original campaign against Lü Bu
- 228 new guarded records (1171 total) cover all main say/text steps 1766–2038, all text-bearing c1_s3 battle scenes, both Hạ Khâu/Bành Thành branches, Hạ Bì persuasion events, sentencing decision and all inspected room talks. Mixed Chinese/Korean source option labels are localized without altering branch destinations.

## CP07E — imperial court, oath, Guangling and Xuzhou
- 327 new guarded records (1498 total). All main say/text steps 2039–2609, all text-bearing c1_s4 original battle scenes, inspected room conversations and branching options translated. Title and location captions use the shared catalog; the underlying script, rewards and route destinations are untouched.

## CP08A — auxiliary UI and source-guard audit
- Added 98 exact interface terms for WebDAV, support, Trainer, locale selection and accessibility; 575 catalog keys total. Added dynamic adapters for file names, HTTP errors, skill-book quantities and recruitment feedback. Actual requests, credentials, stored IDs and rules are unchanged.
- Added direct language selector to More and responsive Vietnamese settings/Trainer controls. Native option group labels now participate in locale conversion, but values remain unchanged. Modal settings no longer trigger the hidden Trainer shortcut.
- Audit now validates every stored translation against the original step/scene/choice/room source and gates the complete opening + first chapter narrative. Extended unit coverage; browser and production acceptance follow separately.

## CP08B — real browser settings and offline production gates
- Added desktop/portrait/landscape settings tests (direct locale selection, persistent locale, unchanged form values, local HTTPS validation, support), plus actual Trainer view in the first camp.
- Added production-only PWA regression: install/cache original shell and Vietnamese font, disconnect, start the actual game, open shop, purchase and learn a special-mode skill, deploy, reach a real battle and save the next round. No debug hook or synthetic gameplay in this test.
- CI checks that all original rules, canonical data, assets and packaging scripts remain identical to CP06. Bash pipeline now propagates strict audit failure. Added Vietnamese development README with explicit incomplete status and original credit.

## CP08C — chapter-one branch acceptance and result presentation
- Added actual browser save-fixture tests derived from the original SCRIPT (not a demo): Giới Kiều room/cancel, Từ Châu fight/peace with save/reload, and all three native bandit destinations. Assertions verify Vietnamese prompts, unchanged state on rejection, party and original flag IDs.
- Completed remaining identified result/ending control labels and dynamic final campaign summary. Inventory now counts later scene choices and ending/prompt text separately rather than undercounting remaining content. Original opening location captions and room action labels were also checked against the catalog (zero exact-source misses).

### CP08D — screenshot-driven presentation corrections

The CP08B production-offline screenshot revealed that the runtime table and extracted item specifications use different historical names for some IDs (23 entries). The Vietnamese lookup now binds both names to the same already-reviewed item ID translation. Added regression coverage for all 63 playable item labels, the actual round-loss summary (both UI notification and battle report), and the strategy count. No original tables, prices, item effects, rules, or saves were changed.

## CP09A — Quan Độ / reunion / Nhữ Nam
- 363 new exact-source records (1,861 total): 197 main texts, 9 route options, 53 battle scene texts, 104 room records in `c2_s0`. Original route choices include fatal admissions, reunion, Tương Dương/Nhữ Nam and Lưu Tích recruitment. No original data or save changes.
- Section-level inventory and strict CI gate for the original main/room/battle narrative; derived scene copies and title labels remain separately inventoried. CI browser and full battle completion remain separate from localization coverage.

## CP09B — shared presentation and native branch acceptance
- Added 170 exact display labels from original caption operations and room controls across all chapters; 749 UI keys. Original stage script values and room IDs unchanged. Normalized Mi Trúc/Mi Phương names to the established glossary.
- Fixed CP09A TypeScript regression (optional choice options). Added runtime catalog coverage tests for native stage and campaign labels and title components; original interpreter tests cover fatal admissions, route reward and recruitment. These are not full battle completion tests.
- Audit derives the runtime battle scene references from actual drama events (378), separates native narrative inventory from derived scene copies, and emits a 70-definition battle coverage matrix with explicit non-certified rendered/completed/save states. Further play-through evidence is required.

## CP09C — real Quan Độ browser route acceptance
- Added a real-browser regression from original interpreter-generated chapter-two room fixtures: Bạch Mã/Nghiệp Thành choices, save and restore after a surviving choice, fatal outcomes, and Tương Dương/Nhữ Nam routes with exact gold and flag checks. Captures actual screen images from the UI. Fixtures skip earlier battles solely to reach the rooms; they do not certify victory or completion of those battles.
- Included in the existing CI workflow. Verification result is pending until the exact commit completes.

## CP10A — Tân Dã and the search for talent
- 337 new source-guarded records for the original `c2_s1` section (195 main texts, 42 scene texts, 100 room records): Tương Dương, Lưu Biểu, recruitment, Giang Hạ, Thủy Kính tiên sinh, first two visits to Long Trung, Từ Thứ and Nam Dương. Strict section coverage included in CI. No canonical data changed.

## CP10B — Long Trung and Khổng Minh
- 155 new guarded records covering all original `c2_s2` main narrative and room prompts/dialogue (109 main records including 20 choices and 46 room records). Từ Thứ leaves, the third visit and the full interactive Long Trung dialogue, including every ask/listen/persuade/weep option, retain original destinations and story operations. No changes to game data or saves.

## CP10C — Tào Tháo nam chinh and Xích Bích
- 334 new source-guarded records (189 main narrative/choices, 91 battle scene text, 54 room records); original Bác Vọng/Tân Dã, Tương Dương/Giang Hạ, civilian evacuation, Trường Bản and Xích Bích narrative. All four chapter-two sections are now strict CI inventory gates. Source line 4098 reverses the two heirs compared to the surrounding dialogue; the literal translation is retained and flagged for editorial review, with no change to succession logic.

## CP10D — reversible runtime story presentation
- Preserve canonical source identity on rendered text nodes for campaign, room dialogue, choices, battle drama and ending. Locale refresh now resolves the same semantic reference instead of losing the source by pre-translating; no data, flag, choice or save mutation.
- Vietnamese continuation button uses the same scroll-first action as click/keyboard; synchronize the existing locale-specific control and focus metadata on a locale change without rebuilding active choice buttons. Browser regression verifies original traditional/simplified/Vietnamese labels and unchanged choice indices and story state.

## CP10E — semantic camp titles and changing objectives
- All 69 native camp definitions resolve their localized title from the verified battle ID and original name; no separate conflicting place-name catalog or source title changes. Added exact display coverage for the 8 previously missing dynamic objectives and the change notification (13 objective events across original battles). Tests exercise real title, notification and report inputs across all chapters.

## CP10F — chapter-two interaction and dual-mode battle acceptance
- Native interpreter tests exercise all five Long Trung questions (including every repeating alternative), exactly-once recruitment, all four Bác Vọng/Tân Dã and Tương Dương/Giang Hạ camp destinations, and stable save anchors. Real-browser fixtures render these choices and use original UI controls.
- Added 140 per-definition engine regressions (70 battles × normal/special), initialization, first-round advancement, encrypted serialization, restored fixed-unit control and deterministic subsequent event replay. These are engine-level early-round acceptance, not browser rendering of every battlefield or successful completion of every battle.

## CP11A — Giang Lăng and Southern Jingzhou
- Localized all 374 native story records in c3_s0: main sequence/choices (182), battle scenes (134), room conversations (58). Original Ma Su recruitment, three-county selection, rewards, Wei Yan/Huang Zhong recruitment and scene ordering remain unchanged. Added strict c3_s0 CI inventory gate.

## CP11B — Jingzhou dispute and Phoenix Chick
- All 362 c3_s1 records localized (221 campaign/choices, 80 battle scenes, 61 room conversations), including repeated Lu Su dialogue, Gong'an battle branches, optional Jiang Wan/Fei Yi recruitment and Pang Tong's county magistrate scene. Original mixed Chinese/Korean choice labels retained as source guards; Vietnamese labels follow their original destinations. Added strict c3_s1 gate.

## CP11C — Yi Province campaign sequence
- Localized the 254 native c3_s2 campaign/choice records: Zhang Song and Fa Zheng, entering Shu, Pang Tong's death, reinforcement, Ma Chao and Ma Dai recruitment, Chengdu surrender/battle choice, and succession. Battle scenes and room conversations still require the remainder of this section; strict section gate deferred until then.

## CP11D — Complete Yi Province battle and room content
- Remaining 215 c3_s2 records (111 battle scenes, 104 room conversations), including the two Luo campaigns, alternate retreat scenes, persuasion/recruitment of Shu officers, Jiameng Pass and Chengdu. Total 469/469 for c3_s2; enabled strict section gate.

## CP11E — Hanzhong campaigns
- Localized all 329 c3_s3 records (163 campaign/choices, 123 battle scenes, 43 room conversations). Preserved the original route options, repeated Wagou battles, reinforcement variants, officer persuasion/duels, rewards and King of Hanzhong acceptance loop. Enabled strict c3_s3 gate.

## CP11F — Jingzhou loss, Wu alliance and Yi Ling variants
- All 292 c3_s4 records localized (216 campaign/choices, 51 battle scenes, 25 room conversations), including Guan Yu survival/death, both alliance decisions, Zhang Fei branches, Yi Ling, White Emperor City and Liu Bei's original death ending. Chapter III now has 1,826/1,826 native records. Enabled strict c3_s4 gate.

## CP12A — Retaking Jingzhou
- All 331 c4_s0 records localized (183 campaign/choices, 98 battle scenes, 50 room conversations), including northern expedition, optional task force and Hefei diversion, Wu cooperation, Xiangyang, Xinye/Nan Commandery and Wan City variants. Strict c4_s0 inventory gate enabled.

## CP12B — Central Plains campaign
- All 272 c4_s1 records localized (124 campaign lines, 139 battle scenes, 9 room conversations), covering task-force commander variants, Chencang/Chang'an, Jiang Wei and Xu Shu recruitment, reunion, Luoyang/Xuchang, Zhang Liao persuasion and the two veteran generals. Strict c4_s1 inventory gate enabled.

## CP12C — Nghiệp Thành and all campaign endings
- All 235 c4_s2 records localized (134 campaign lines/ending labels and 101 battle-scene lines), including alternate final battles, defeat ending, Cao Cao revelation, and Han restoration ending. All 5,351 native narrative records now localized with exact-source guards. This is narrative coverage, not yet full graphical/audio/gameplay playthrough acceptance. Strict c4_s2 inventory gate enabled.

## CP13A — product acceptance: installation metadata, result loot and offline recovery
- Vietnamese PWA manifest and Apple home-screen title follow the selected locale. Original manifest, app identity, scope, start URL, icons, and original Chinese behavior stay intact. Installed OS shortcuts may retain their previous label until refreshed by the platform; native OS packages are not certified by this change.
- Battle-result lists of multiple skill-book quantities are now localized as a fully recognized list; unknown entries preserve their original text rather than guessing. No inventory or reward calculation changed.
- Browser assertions cover installation metadata during locale roundtrips; the production offline test checks both cached manifests and uses the real title/load UI to restore the encrypted round-2 save and advance to round 3. CI must complete on this exact checkpoint before these new acceptance checks are called verified.

## CP13B — Vietnamese tactical HUD and typography acceptance
- Reviewed the actual CP13A evidence artifact 16846466029: the current Vietnamese menu and log are localized, but the inspector only showed the first two of six core stats at 1280×800. The user's older screenshot is not treated as a current localization defect.
- Compact two-row turn header with dedicated next-unit action; preserve officer portrait and primary HP/morale/MP and six tactical stats ahead of scrollable skills and notes. Keep command grid readable, improve disabled-button contrast and report legibility within the existing original navy/gold artwork. Balance long Vietnamese title lines without truncation. Original Chinese styles and world/hitbox geometry are unchanged.
- Extend the existing actual first-battle browser regression to verify five desktop viewport sizes, all six core stats visible, control/status bounds, no overlap, minimap, localized core text, menu geometry and canonical battle state invariant across resizing. Touch layout retains the existing native toolbar and full-size targets; full portrait/landscape gameplay and special-mode visual acceptance still require dedicated checks. No claim of completed full UI/UX until the new CI screenshots are visually reviewed.

## CP13C — Windows PWA build portability hotfix
- Owner's Windows production build reported `ENOENT` with a duplicated `E:\\E:\\` drive prefix after Vite succeeded. Convert the dist file URL via Node's `fileURLToPath` instead of reading URL.pathname; this also handles spaces and non-ASCII directory names. No cache policy, game rules, save format, or original asset changes.
- Add an independent Windows CI job building the actual production app, checking the generated service worker and Vietnamese manifest precache entry. Narrow the protected-path exception to the reviewed generator file only. The previous CP13B inspector layout acceptance failure remains open; this hotfix does not mark that UI gate as passed.

## CP13D — owner-tested opening UI and consistent Vietnamese typography
- Addressed the exact missing strings from the owner's screenshots: automatic lineup confirmation, prior-lineup preview, both equipment explanation combinations, numeric attack/defense/movement and recovery gains, equipment accessibility labels. All changes are display-only; original equipment calculations and IDs remain unchanged.
- Reduce Vietnamese default copy from 20 to 18 logical pixels and refine secondary labels, title, dialogue, shop, save UI and HUD independently. Preserve touch targets, native pixel art and camera coordinates. Desktop camp roster and shop scroll independently; retain both positions and focus when the camp redraws. Save dialog keeps header and archive actions visible while the slot list and original security explanation scroll. Empty writable slots no longer appear disabled by row opacity.
- Reviewed CP13C evidence 16846177894: last HUD stat row clipped; reclaim space from header/portrait/command spacing without weakening six-stat acceptance. Capture failed HUD frames and bounds. Browser regression now opens real lineup, comparison, history, scroll and save surfaces. Windows build passed at CP13C; full CP13D CI and visual review remain required.

## CP13E — gameplay-wide localization inventory and runtime event coverage
- Reviewed original native battle data (70 definitions, 457 drama action references, zero direct talk actions; 378 unique referenced scenes remain covered by the source-guarded narrative inventory). Class, terrain and weather tables have exact catalog entries. Found remaining runtime-only gaps in floating combat labels, reinforcement/skill-book banners, strategy command MP costs and target previews, treasure rewards, full inventory messages and terminal battle reasons.
- Added 15 source catalog entries and narrowly scoped numeric/message grammars, retaining Chinese canonical strings and original rules. Extracted the existing canonical event description function into a testable presentation module; the game and audit now use the same function. No changes to battle data, rule logic or save schema.
- Added a strict evidence-producing test on 70 native battles × two modes, real early-turn engine event batches, all strategy previews, unit warnings and native guide/duel triggers. The full audit writes `artifacts/gameplay-localization.json` with unique strings, event types, per-battle cases and unresolved original text (including on assertion failure). It is not a certificate of all reachable battle paths, actual human playthroughs, or image/canvas visual parity. Unknown prose remains original rather than being silently guessed. CP13E is pending actual CI results.

## CP13F — zero leakage beyond the tactical engine
- Localize 22 original archive/crypto, native WebDAV and trainer errors plus contextual import/export/save failure and slot-number messages. Keep unknown diagnostics visible as unresolved; do not mask unknown Han text to force acceptance. No changes to parsers, encryption, native bridges, saves or game rules.
- Vietnamese settings now name all language options in Vietnamese, preserving the original persisted language IDs and Chinese option names outside Vietnamese mode. Action-menu tooltips expose the same original cost/disabled reason as the accessible label and pass through localization. Align secondary dialog typography, guide/report wrapping, status readability and scrollbar colors with CP13D tokens.
- Added shared real-browser text/tooltip/accessibility audit with JSON evidence on existing title, mode, dialogue, camp, formation, menu, report, save, settings, support, trainer and production offline paths; actual corrupt JSON import tests the displayed error. Audit does not certify embedded artwork, unvisited branches or all canvas effects. Original language default and native language-cycle behavior are retained in this checkpoint. Full CI remains required.

## CP13G — visual completeness and consistent tactical Vietnamese
- CP13F verified CI (49474266113): 719 tests, 2,818 unique gameplay strings, no Han leaks within the sampled surfaces. Visual review of the actual 1280×800 HUD still showed partial equipment notes and a clipped old log line.
- Vietnamese inspector now exposes the original item/equipment/strategy notes and special-mode passive actions in a dedicated read-only detail dialog. Core stats remain visible; modal and nested skill help preserve selection, camera, battle state and focus. Original Chinese inspector remains in its existing layout.
- Desktop log fits complete notifications into the available space; all five recent original notifications remain available in a new expandable section of the existing battle report. Position battle notifications over the map, not the right HUD, and adjust duration to the length of the Vietnamese message. Touch report behavior and existing report contents remain available.
- Use Thống ngự for the attribute, Tải bản lưu consistently, Thăng tiến và chiến tích, natural turn/reinforcement/recovery messages. Do not rewrite narrative uses of the verb thống lĩnh or canonical game data.
- Extend existing browser tests with actual detail/nested skill interactions, whole log row geometry across desktop resolutions, full recent log access and an actual defeat result. This checkpoint does not claim complete artwork localization, default-locale change, full mobile gameplay acceptance or all reachable outcomes. CI and screenshots must be checked.

## CP13H — consistent catalog and actual touch gameplay acceptance
- Found four conflicting exact-source UI mappings in CP13G (three phase labels and objective-change label). Resolve them consistently, retaining all semantic keys. Add a strict no-Han/NFC/exact-source consistency test across the 799 UI entries and 709 data entries. Narrative prose is not globally rewritten.
- Add actual native engine give/drop/gain/full-inventory tests on the opening battlefield in both modes, using the same canonical event presentation and audit. The early-turn simulation and 70×2 case gate remain unchanged; rare action evidence is reported separately.
- Add actual Vietnamese touch gameplay browser path in portrait 390×844 and landscape 844×390: native opening, special mode, selection, inspector and nested skill, report, item submenu, wait, system menu and next round. Check reachable six stats, touch hit targets, read-only state integrity, DOM/tooltip language and screenshots. Compact report/detail dialogs for short screens. These are new acceptance gates pending CI; no claim of full mobile or campaign completion.

## CP13I — game-language polish and mobile input hotfix
- Owner clarified that natural game terminology, concise action labels and useful information hierarchy are the goal, not increasing text or dictionary counts. Add permanent product UX guidance to AGENTS.md. Refine existing title, mode, skill, outcome, objective, history and archive copy; keep source keys and gameplay meaning, no new UI surfaces. The mode chooser still explains the two combat modes, and the save note retains the public-key/modification limitation.
- CP13H CI 49477531321 passed unit and Windows builds plus desktop UI, but actual portrait gameplay failed at the departure dialogue: the fixed rotate button intercepted the visible Yes button. Reserve the actual touch bar footprint throughout Vietnamese screens, not only active combat; assert real hit testing before the native touch action. No forced clicks or test bypass. The new checkpoint requires full CI and visual acceptance; CP13H is not certified.

## CP13J — touch command ownership and camp navigation
- CP13I CI 49478543894 passed desktop gameplay and the original blocked departure dialogue on portrait. Its new mobile test stopped at end-turn confirmation: the command disabled its own button before the delegated bubble handler could close the touch system; the system overlay intercepted the visible Yes button. Close the touch system before invoking an enabled command, also when opening dialogue; prevent reopening during a blocking dialogue. The regression now tests actual end-turn hit testing, not force-clicks.
- Compact portrait HUD with turn/limit/phase/weather beside the next-unit control, explicit screen-pixel text metrics and 44px touch targets. Keep the map transform and six core stats; test the initial portrait inspector for full visibility without scrolling.
- Direct in-panel camp navigation for items, officer information and shop, avoiding a new popup or long scroll. Retain the same inventory, purchases and independent desktop panes. Show carried-item capacity, distinguish reserve state/action from the battle wait command, and disable already-impossible deployment/inventory actions with meaningful reasons.
- No change to battle rules, original data, assets, saved state or Chinese translations. The new product changes require CI plus screenshot review; CP13G remains the last fully green checkpoint before these changes.

## CP14A / CP15A — battle flow and game-language polish (parallel)
- CP13J fully verified, CI 49481352520, artifact 16853055175. Actual landscape screenshot shows only officer identity above a large minimap reservation; deploy screenshot uses raw coordinates and a large empty roster panel. Product priorities are readability and actionable information, not text volume.
- Vietnamese battle briefing separates objectives, failure conditions, turn limit, enemy count, commander and actual deployment list; contextual help stays accessible in the existing screen. Manual deployment permits choosing any unplaced officer directly, uses original portraits and stable IDs, marks current/placed states rather than requiring players to interpret map coordinates, and keeps the original grid/cell hitboxes and automatic placement. Result screen separates battle identity, outcome, actual tally, officer rows and persistent actions. Chinese behavior and saved state are retained.
- Compact landscape HUD uses a smaller horizontal minimap in its original sidebar, two-column turn status and screen-pixel type sizes. It retains camera gesture and minimap data, not a substitute map; visual acceptance requires all six core stats on initial selection in both touch orientations.
- CP15A refines the 15 passive skill descriptions against exact source mechanics and numbers; use Hiệp kích for the assist skill, keeping original skill ID/source and all activation limits. Refine duel and mission terminology. No narrative-wide mechanical replacement or alteration of native gameplay/skill balance.
- Actual desktop and touch browser tests cover briefing, guide, manual selected-officer assignment/removal, auto deployment, result footer and both landscape/portrait HUD core metrics; full CI and screenshot review required. The remaining CP14/CP15 surfaces, artwork, full campaign and platform acceptance are still open.

## CP14B / CP15B — tactical submenu and skill compendium
- Existing tactical submenus identify the current command/item and show actual item effects. Direct Back is available without a separate modal; original Escape/touch Cancel and engine actions remain. Strategy entries visually separate their actual MP cost from their name, with the canonical accessible name retained.
- Disabled equipment use explains that equipment is already active; unavailable transfer explains that no nearby unit can receive it. Use Hóa giải consistently for resisted strategies, and concise item/skill copy. No gameplay mechanic, balance or item ID changed.
- Existing skill book catalog gets stable navigation/feedback, scrollable contents and aligned descriptions/action rows. Actual browser tests open and return through native item menus; production offline still purchases and learns the original skill, now also checking that header and feedback remain visible while browsing.
- CP14A/CP15A remains under browser acceptance; this follow-on checkpoint retains all previous regression gates. Further campaign, artwork, and full visual/typography review remain open.

## CP14C — landscape HUD acceptance repair
- CP14A/B CI failed at the new strict landscape initial-inspector gate (only attack and defense visible; four stats below the viewport). Desktop and portrait flows passed, Windows/Linux builds passed, production offline was skipped by the failed browser gate. CP13J remains the fully verified baseline.
- Resolve competing space requirements instead of shrinking the whole game: reuse the actual minimap in the unused left part of the fixed touch toolbar on landscape widths >=600px. Give the inspector a screen-pixel width with a map-width floor. All other modes restore the same minimap to its original stage location. Camera/pointer implementation and rule state remain unchanged.
- Retain the strict six-stat check and record an initial screenshot and geometry even on failure. Add true minimap tap, bounds and toolbar-overlap checks; no forced clicks or acceptance exceptions. Full CI and image review remain required.

## CP14D / CP15C — title clarity, dialogue reading and editorial game language
- Review the CP14B title, opening and formation screenshots from artifact 16852823819. Keep the native background, seal and portraits. Title's existing mode button shows the selected mode in Vietnamese; the existing new/load action reflects actual save availability. Chinese title labels, locale cycle and mode picker remain unchanged.
- Vietnamese dialogue uses an independent reading area and reachable action row, preserving the original source-bound text nodes and native choice IDs. Continue reveals unread text first. No new modal, no automatic skip. Add actual opening resize/read/advance acceptance and title mode roundtrip tests.
- Manually edit 44 source-guarded narrative records (prologue through the Lạc Dương departure and one meta narration correction). All 5,351 source strings and stable IDs remain unchanged. Refine Thư Hùng Song Kiếm and capitalization of Đại xoáy nước; do not globally replace character names, pronouns or distinct item/strategy names. Full narrative language editing is not yet certified.
- Full narrative contract now also checks NFC and leading/trailing whitespace. CP14C's landscape gate remains required. CI and visual acceptance of these changes remain open.

## CP14E — native panel surface consistency
- Owner reported an almost-black rectangular background behind the three camp navigation buttons (items, officer information, shop). The cause is the sticky header's flat `var(--navy)` background, while the enclosing card uses the original repeated `/assets/ui/blue.png` texture.
- Restore the same native opaque blue texture in camp navigation and the equivalent tactical submenu header. Preserve the sticky behavior, control dimensions, scroll handling, and all gameplay/state logic. Add real-browser computed-style checks for both surfaces; existing navigation/scroll and screenshot checks remain. Visual review and full CI on this exact commit are required.

## CP14F — responsive camp roster and intact Vietnamese officer names
- Owner's 962×393 screenshot shows Quan Vũ rendered one character per line, clipped camp content and adjacent officer-information columns colliding. The three sticky navigation controls were introduced by CP13J as convenience shortcuts; they are not recovered DOS controls. Retain them for this focused fix pending any owner decision to remove them.
- Replace the fixed auto-width deployment-status track with naturally wrapping name/status/metadata rows. Keep complete words and original roster state/labels. Make information values explicit, wrap them within their own fields and keep equipment lists across both columns. On short landscape displays use available screen width rather than scaling the old narrow camp card; touch landscape keeps both independently scrolling panels and reachable header/footer. Small touch layouts use one column. No new controls, art or gameplay rules.
- Extend real desktop and touch campaign UI tests to check the original three officers' names remain single-line at the opening, all labels stay inside their respective columns, touch controls remain usable, and resizing to the owner-reported 962×393 viewport preserves game state. Full CI and actual screenshot review are required.

## CP14G — remove non-original camp shortcut bar
- Owner explicitly requested removal of the three CP13J navigation buttons (Vật phẩm, Thông tin võ tướng, Cửa hàng). Remove their markup, delegated jump handler and all dedicated styles, including sticky scroll offsets. Keep the original section headings and all inventory, officer information, equipment, shop, skill book, deployment and save actions. Retain CP14F responsive sizing and intact-name geometry, original panel texture, carried-item count, native scrolling and focus/state restoration. The tactical submenu texture correction is unaffected.
- Desktop and touch camp layout tests require zero shortcut controls and all three original sections; desktop checks ordinary scrolling to each section, independent roster scrolling and unchanged campaign state. Full CI and screenshot review remain required.

## CP15D — runtime battle confirmation localization
- Owner screenshot exposed the untranslated automatic end-turn prompt after all units act. The actual confirmBox literals for both all-acted and unacted-units branches were absent from the UI catalog; previous mobile/production browser tests clicked Yes without auditing the question. Add exact-source Vietnamese entries for both, preserving original choices, engine logic, canonical strings and save format.
- Unit regression inventories all literal confirmBox calls in main.ts and asserts translations, including traditional and simplified variants of the two end-turn questions. Desktop browser exercises manual cancellation and actual wait commands until the automatic prompt, checks the rendered Vietnamese question and cancellation state, then audits the existing withdrawal prompt. Touch and offline paths inspect the visible question before confirming. No new controls or UI surfaces. This targeted fix does not certify all runtime strings; full CI and image review remain required.

## CP15E — runtime source inventory and missing presentation strings

- CP15D run 49509605336 passed Windows, typecheck, unit tests and desktop gameplay, including the automatic last-unit prompt, but failed mobile landscape at the existing detail-button viewport bounds; offline acceptance was not reached. This is not a verified release.
- Review actual source presentation in main, battle event/report/forecast, skills, scene, archive/crypto, WebDAV, trainer, support, result, story, stage and native bridge messages. Found untranslated late-campaign history headers, damaged local-save startup warning, exceptional battle-step/log text and additional native WebDAV/credential errors. Add exact-source catalog entries and anchored formatting only, preserving the original data and behavior.
- Add a strict source-derived regression for literal display strings, native bridge errors, and representative generated templates. Its explicit exclusions cover source fragments, developer diagnostics and native-only rendering; it is not a complete enumeration of dynamic game states. A real isolated damaged-save browser profile checks the existing title warning without modifying its damaged payload. Extend live browser text auditing in a follow-up commit.
- Original title and the four core UI texture files were inspected visually; no embedded Chinese text was identified in these five images. The remaining image inventory, canvas output on all paths, independent developer stories, Android-native toast/exit/file dialogs, and packaged application metadata are separate acceptance gaps. Catalog entries for platform strings do not imply those native surfaces are already wired to the game locale.
- Preserve CP14G removal of the three camp shortcuts, CP15D translations, original artwork, rules, data, save schema, native packages and both Chinese modes. Do not publish as fully localized until evidence is complete.

## CP15F — continuous rendered-text acceptance

- CP15E run 49514478236: Windows build, typecheck, protected paths, native narrative inventory and all other unit assertions passed. New source scan counted 496 literal/surface cases with one console-only diagnostic at src/pwa.ts:5. Classify that exact diagnostic separately (not a rendered player string), retain strict missing-text gate, and explicitly include the saved-credential bridge error constant.
- Add test-only mutation/frame monitoring to the actual desktop opening and battle, touch portrait/landscape, and production offline journeys. Inspect rendered DOM text, visible accessibility/tooltip strings, title and visible canvas drawText calls after locale conversion. Persist observed misses, including those between screenshots and across offline reloads. Offscreen texture text is recorded separately because texture creation alone does not prove that text reaches a visible frame. No runtime control or game-rule change.
- The monitor and source checks supplement, not replace, existing scroll-area/pseudo-element checks, full narrative and engine gates. Native OS dialogs and bitmap visual acceptance remain explicitly separate. No claim of a completely Vietnamese build without passing CI and reviewing the evidence.

## CP15G — complete native stage actor label inventory
- CP15F CI 49514981979 passed Windows production build, original data/assets protection, font, narrative, typecheck, all units including 496 source-literal cases, and Linux production build. The new continuous desktop audit correctly failed on eight rendered tooltip/accessibility strings (李傕, 郭汜, 少女, 夫人, each in title and aria-label). Mobile and offline acceptance were not reached.
- Root cause: scene actors use StageInfo.names from stages.json, not exclusively the officer/speaker/battle-unit tables previously audited. Inspect all 417 stage definitions and 173 unique nonempty actor names. The exact-source comparison found 12 names absent from the catalog/data labels. Add all 12, including later-campaign actors, not just the four observed in CI. No stage, actor ID, dialogue, gameplay, art or UI control changes.
- Add a strict complete StageInfo.names translation check for all 173 names, with original stage/actor identifiers in any failure. Check exact Vietnamese labels in both traditional/simplified variants. Also audit the actual opening room actor surfaces in desktop and touch flows before entering camp. Continuous runtime monitor remains unchanged and mandatory.
- Previous mobile landscape bounds defect remains a distinct open issue (CP15D). Do not claim the complete workflow passed until exact-commit CI reaches and passes mobile and production offline.

## CP15H — mobile viewport resize feedback repair
- CP15G CI 49518799490 passed Windows/Linux builds, 173 stage actor names, 496 literal cases with zero missing, all unit regressions, desktop continuous text audit and portrait gameplay. Landscape failed again: the actual detail button x=887.811, width=60.106 lies outside the configured 844px viewport. Offline was skipped.
- Reproduced the underlying resize feedback independently in a real Chromium mobile-emulation fixture: an absolutely positioned, scaled stage sized from visualViewport grows to 962px, then after 962x393 -> 844x390 the visual viewport and innerWidth remain 962px (auto-zoom ~0.877) while documentElement.clientWidth correctly returns 844px. The previous stage drives the next layout. A fixed stage or clamping to the actual layout viewport breaks the feedback; both were verified in the isolated fixture. This is a mechanism reproduction, not a full-game local run.
- Scope the runtime correction to Vietnamese touch presentation. Compute the visual/layout viewport intersection before fit and orientation actions, preserve smaller keyboard/pinch viewports and safe-area offsets, and make the scaled stage a fixed viewport surface so stale document overflow cannot drive automatic zoom. Preserve existing fit formulas, assets, map transforms, actor/game state, controls and Chinese-mode layout.
- Strengthen the actual mobile camp and battle regression using Playwright's configured viewport instead of inflated innerWidth. Record real root/visual/stage/side geometry after resize, verify 962x393 -> 844x390 both in camp and with a selected unit, retain six-stat and 44px touch-target checks, require actual detail hit testing and tap, and preserve state across resize. No forced clicks, relaxed geometry, disabled leakage monitor or workflow bypass. Full exact-commit CI is still required.

## CP16A / CP17A — synchronized Vietnamese combat language and live camp transactions
- Baseline CP15H 06383b0a is verified: CI 49520764443 passed both OS builds, 730 unit tests / 41 files, 5,351 native narrative records, 173 stage labels, 496 source-literal cases, 2,823 sampled gameplay strings, desktop, touch portrait/landscape including resize, and production offline save/reload. No observed Chinese leakage on those sampled paths. Artifact 16869551837 is the verified Web build; 16869776155 is verification evidence.
- Fix an actual camp presentation defect: shop markup was computed once at camp entry, so disabled affordability flags could stay stale after a purchase, skill-book purchase or trainer refresh. Render the original shop entries from current gold on every existing render; leave prices, bag transactions, rule checks and saves unchanged. Restore focus only to enabled controls. Vietnamese shop labels expose the actual item and price, with a localized insufficient-funds tooltip. Keep the original buttons and artwork.
- Harmonize the combat inspector's contextual numeric labels Công/Thủ with equipment effects while retaining Tấn công as the action and Phòng thủ in the terrain description. Keep Binh lực / Mưu lực terminology, clarify the next-unit help and the existing Chờ lệnh command's action-ending behavior, and supply full Mưu lực help on the existing ML cost label. Improve shop price/effect line allocation and numeric stat alignment without reducing typography or adding navigation.
- Extend the actual desktop UI flow to buy an item, give it to the selected officer, return it to the bag, spend to insufficient funds and assert every price button against actual game gold and original prices. Offline flow checks item affordability after buying/learning a skill book. Desktop and touch verify exact six stat captions and existing command tooltip. Existing strict geometry, continuous leakage monitor, original data/asset guard and all CI gates remain mandatory.
- This is a focused implementation of coordinated presentation/state consistency, not completion of all CP16–18 goals. Full narrative editorial review, remaining artwork and native platform acceptance are open; no new production build is certified before exact-commit CI and visual review.

## CP17B — compact mobile unit identity alignment
- Owner accepted keeping the existing Chi tiết button and auxiliary information dialog, but the 964×451 screenshot shows the 44px touch button making the name row too tall, pushing the affiliation/class and level downward. The Vietnamese stats and detail content remain intact.
- Give the existing officer identity fields explicit class names and use a Vietnamese touch-only grid: the portrait and name align at the top; the three information rows remain contiguous; the existing detail button spans all three rows in its own column. Allow normal word wrapping when necessary; no truncation, reduced font size, new control or removal of detail information. Original Chinese and desktop layout remain unchanged.
- Extend actual selected-Quan-Vũ mobile regression to assert row spacing, top alignment, non-overlap of text with portrait/button, viewport and panel bounds, a real reachable 44px detail target, and preserved battle state. Include the exact owner viewport 964×451, existing 962×393/844×390 landscape resize, and portrait. Existing actual detail/skill dialogs, six-stat HUD, end-turn, continuous localization and save/offline gates remain required.
- CP16A/CP17A baseline 13996e37 passed CI 49531907155. CP17B requires separate exact-commit CI and screenshot review.

## CP17C — synchronize all remaining Vietnamese-added controls
- Compare current runtime against Web baseline 6bf8a746: the three camp jumps are removed; remaining additions are Continue, direct locale selector, officer Details/Close (owner approved; CP17B), recent notifications, briefing help disclosure, selectable formation queue and tactical Back. Do not introduce another control or silently remove any accepted information.
- Normalize the existing Continue touch target independently of the dialogue reading area. Use one native label for language selection (remove duplicate heading/label text), and keep the native selector responsive. Restore native disclosure markers to the briefing help, consistent open/focus styles for both disclosures, and reserve report header/filter/footer space when recent notices expand. Preserve all log entries and allow scrolling.
- Formation queue uses explicit number/portrait/identity columns with responsive minimum widths and updates the existing selection state in place, avoiding a whole-card repaint for selecting an officer. Placing/removing units and automatic deployment still use the same original coordinates, state transitions and rules. Tactical submenu separates Back from wrapping name/effect text, constrains unusually long context with its own scroll, and reserves actual sticky-header height when scrolling action rows.
- Add a shared real-control geometry, visible text and hit-testing check. Actual non-skipped opening on both touch orientations exercises Continue without skipping unread text; real briefing toggle, manual officer placement/removal, recent notifications expand/collapse, submenu Back/action targets and locale selection test existing interactions and state preservation. All prior localization, viewport, core HUD, production offline, original-language and protected data/asset gates remain mandatory.
- CP17C is a coordinated UI refinement, not a claim that every screen or every campaign branch has been visually accepted. Exact-commit full CI and screenshots are required; retain the CP17B owner-approved detail view and its dedicated geometry tests.

## CP17D — shared native control visual contract
- Owner clarified that useful additions are welcome only when compact, visually native and helpful; the removed oversized camp navigation and the detail-button identity gap are concrete anti-patterns. Keep the three camp shortcuts removed; preserve the approved detail dialog and all remaining CP17C controls. CP17C CI 49539657920 completed successfully before this change.
- Consolidate the scattered Continue, Details, detail Close and Back metrics into one secondary-action role using the existing native .btn skin, with natural short-label widths and common Vietnamese secondary typography. Keep at least 44 CSS-pixel touch targets without setting the height of neighboring text rows. No new actions, icons or popups.
- Keep formation selection in the original blue/gold state palette; read-only placed rows use the actual blue panel texture instead of a separately designed fill. Remove extra vertical padding around the recent-notification section; use native disclosure markers and common spacing for both existing disclosures. Locale selector remains the same native field style as other display selectors.
- Strengthen the real control audit for native font, texture, button background/border and highlighted ink, one-line short labels, opening roster names, native disclosure semantics and matching select-field styles. Inspect Details and Close on actual desktop/touch flows as well. These gates supplement existing real taps, viewport and gameplay/translation checks; no assertion is relaxed. Full CI and visual acceptance of CP17D remain required.

## CP17E — role-aware native surface acceptance
- CP17D CI 49542318096 passed Windows/Linux builds, font, protected gameplay/data/assets, localization inventory, type check and all unit regressions, then stopped in desktop browser at desktop-brief-help: panelImage "none". The failed-run artifact 16881185907 contains the actual battle-brief.png and desktop-brief-help-control.json. The screenshot and geometry show a reachable one-line Vietnamese disclosure on the original translucent card over title artwork, not a missing-texture bug.
- The native base CSS intentionally defines two backgrounds: ordinary panels use /assets/ui/blue.png; #screen.scroll .card uses rgba(12,20,48,.94) over /assets/title.png. The CP17D texture gate incorrectly required the former for both. Classify the existing briefing/deployment/result artwork overlay by its real DOM role and require the exact inherited color, absence of an extra card image and actual original title artwork. Keep the strict blue texture requirement on all ordinary panels. Continue enforcing native button skin, font, line rectangles, bounds, hit testing and all previous localization and gameplay gates.
- This checkpoint changes acceptance classification and documentation only. No CSS, HTML, runtime, artwork, rules or data changes; CP17D controls and CP17C verified baseline remain intact. Offline was not reached by the failed workflow, and full exact-commit CI is still required.

## CP18A — full information completeness and meter alignment
- Owner accepted CP17E visual style and control sizes. CP17E 892e532f / CI 49704644281 is the fully verified baseline. Preserve controls, approved Details dialog, original Chinese modes and removed camp shortcuts.
- Inspect the actual CP17E 964×451 and portrait HUD screenshots. HP text reads immediately against the label in special mode. Source comparison against original Web 6bf8a746 confirms hpBar() deliberately omits the HUD HP gauge in special mode (battlefield health bars); normal mode retains the original orange gauge. Fix the actual alignment defect rather than inventing a second gauge: explicit numeric spans and independent label/gauge/value columns. Preserve every current/max number, existing gauge values, normal/special semantics and original palette.
- Keep Details content in an independently scrollable body, with long skill captions able to wrap without clipping. The original note grammar, data, order, modal layout and approved buttons are unchanged.
- Actual browser acceptance now compares selected slot, level, all three meter values/fills, all six computed stats, warning text, original notes, full detail item/equipment/strategy text, passive skill IDs/names/status and block probability against the live rule/data state. Exercise repeated actual bought/carried items in normal mode, both modes on touch, and the existing production offline learned skill flow. Check actual rendered line rectangles and scrolling for Details, prebattle control explanation, submenu context and recent messages. Existing exact text, viewport, native-control, state-integrity, original source/asset and offline gates remain.
- No new control or gameplay change. These checks cover the exercised journeys, not every reachable unit, campaign branch or OS surface. Full CI and actual visual review of this exact commit are required.
