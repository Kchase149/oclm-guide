# OC Light & Magic — AI REBUILD kit (START HERE)

Goal: a **carbon copy** ("SpaceX edition, Falcon 1 → Falcon 9") of https://oclightandmagic.com — 1:1, not an interpretation.
The real site is plain static HTML/CSS/JS in this repo's root. **The repo files are the source of truth.** This folder only documents them.

- `PROMPT.md` — paste into Google AI Studio / Muse.
- `FILES.md` — every code file with raw URL (for URL-only builders).
- `ASSETS.md` / `assets.json` — every video/image/font with size, dimensions, duration, raw + live URL.
- `LINKS.md` — live site, repo, Stripe, Cal.com, policies, CDNs.
- `screenshots/` — target visuals, desktop 1440x900 and mobile 390x844, per section.

## Page structure (index.html, in order)
1. **Intro** — Three.js 3D red hardcover book on a dark matte studio backdrop (`js/intro.js`, `css/intro.css`, `js/vendor/three.module.min.js`; static fallback posters `assets/intro-poster-*.webp`). Buttons: **Press play** (`.intro-play`) and **Skip to site** (`.intro-skip`).
2. **SpaceX intro film** — after Press play the film plays (`assets/media/founders/spacex-main-n16-t813v.mp4`, poster `assets/media/naturescall/spacex-page-poster-t963.webp`). Scroll is locked for `VSL_HOLD_MS = 8000` (8 s) then unlocked (`js/intro.js` line ~24). On desktop (min-width 768px and aspect ≥ 4/3) a low-res canvas "film wash" glow is drawn from the playing video behind it (`startFilmWash` in `js/intro.js`).
3. **Grass moment** `#grass-moment` — full-bleed grass video (`assets/media/naturescall/nc-grass-1080/720-t875.mp4`).
4. **Tesla Energy / JQ section** `#jq` — Tesla installer home image, Tesla Energy mark, "Are you a Tesla Energy Certified Installer?" callout + **Book a call** (→ #contact); Pearl's film VSL `#vsl` (`pearls-film-t962.mp4`) with play / sound / mute controls (`js/jq.js`, `css/jq.css`, `js/audio-controls.js`).
5. **Logo carousel** — "Our philosophies come from those who work in…" Pearl's, Pink's, Four Seasons, SpaceX, Tesla, Meta (looping row, `css/contractors.css`).
6. **Jobs/products showreel loop** (`assets/media/bloom/approved/jobs-marketing-t787.mp4`).
7. **Tier 1 "Appetizer — Worth the Stop" $7,500 + $1,500/mo** (`#tier1`): star button **Watch** plays `star1-t813v.mp4` (`js/starclips.js`, `css/starclips.css`); brand board "A bespoke website" with Pink's site film; **Custom Film upgrade · $12,500** card and "+ Add Custom Film upgrade (+$12,500)" toggle (`js/t990.js`, `css/t990.css`); Google "near me" search pill + Local SEO geogrid Before → After (`assets/media/seo/geogrid-*.webp`), "Ongoing Local SEO · $1,500/month".
8. **Tier "The house favorite — Main Course — Worth the Detour" $25,000** (`#tier3`): star2 clip, Detour VSL with Play film.
9. **Tier "Dessert — Worth the Journey" $150,000** (`#tier2`): star3 clip, brand lookbook (Pearl's badge/wordmark, site film, van wrap, cap, polo mockups), included-items details.
10. **Contact** `#contact` — "Reserve your table." Reserve My Package; **Reserve with $2,000 deposit** → Stripe https://buy.stripe.com/aFaeVc13Q9Gj55E00oc7u0H ("Credited to your total. Non-refundable."); **Book a Call** → Cal.com; legal consent links (`js/form.js`, `js/pricing.js`, `css/t863.css`).
11. **Footer / FAQs** `.colophon` — FAQ list, sales@oclightandmagic.com, 949-393-8142, policy links.
12. **Modals** — film lightbox (`.t863-modal`, `js/t863.js`) and "Add a Custom Film?" popup (`#t990-up-pop`).
Other pages: partner.html, terms.html, refund.html, privacy.html, cookies.html.

## Design system (from styles.css / css/*)
- Colors: brand red `#BD2333` (primary), `#A61F2D`, `#8e1a24`, `#7d1520`, `#6b1e17`; navy `#20325A`; paper/cream `#f6eedb`, `#fbf6ea`; ink `--ink:#18120c`, browns `#2d241c`, `#5d4a37`. Aged-paper background images `assets/paper-*.jpg`, `edge-left/right.webp`.
- Fonts: **Schola** (self-hosted `assets/schola-*.otf`, fallback Century Schoolbook/Georgia) for headings/prices; **Epilogue** (Google Fonts 400/500/600/italic); Baskerville/Garamond stacks in contractors.css; Helvetica Neue for UI.
- Spacing tokens: `--g1 8px, --g2 16px, --g3 24px, --g5 40px, --g6 48px` (mobile 32/40), `--rhythm clamp(18px,1.6vw,28px)`, `--cw min(560px,100%)`.
- Breakpoints: mainly 600px (mobile), also 380, 700, 760, 768, 801px; `css/t840-mobile.css` holds mobile overrides. `prefers-reduced-motion` respected throughout.
- Motion: 3D book open, 8 s scroll hold, film wash (desktop only), looping logo carousel, star-tier clips, offscreen videos paused / lazy-loaded.

## Staged plan
- **Falcon 1** — static layout, verbatim copy, all assets, matching `screenshots/` at 1440 and 390.
- **Falcon 1.5** — interactions: Skip, star Watch clips, VSL controls, Custom Film toggle + popup, lightbox, FAQ details, logo loop.
- **Falcon 9** — full Three.js intro book, SpaceX film with Press play + 8 s scroll lock/unlock, film wash, tiers + Stripe/Cal links, all motion, mobile/desktop differences — identical to live. Fastest path: copy the repo files unchanged.
