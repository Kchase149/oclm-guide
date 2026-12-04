# MASTER PROMPT (copy everything below into Google AI Studio / Muse)

Build an EXACT 1:1 carbon copy of https://oclightandmagic.com — pixel-for-pixel and behavior-for-behavior. Do NOT redesign, rename, restyle, reorder, "improve", or add anything. Do not invent copy, stats, testimonials, or prices.

Source of truth is the GitHub repo https://github.com/Kchase149/oclm-guide (branch main). Before writing anything:
1. Read AI-REBUILD/README.md: https://raw.githubusercontent.com/Kchase149/oclm-guide/main/AI-REBUILD/README.md
2. Fetch and read EVERY file in AI-REBUILD/FILES.md (https://raw.githubusercontent.com/Kchase149/oclm-guide/main/AI-REBUILD/FILES.md) — index.html, styles.css, all css/*.css, all js/*.js, js/vendor/three.module.min.js. Keep the same file/folder structure and the same load order of <link>/<script> tags as index.html.
3. Use the exact asset URLs from AI-REBUILD/ASSETS.md (https://raw.githubusercontent.com/Kchase149/oclm-guide/main/AI-REBUILD/ASSETS.md) — do not substitute stock media. Raw base: https://raw.githubusercontent.com/Kchase149/oclm-guide/main/ (live mirror: https://oclightandmagic.com/).
4. Look at every image in AI-REBUILD/screenshots/ (e.g. https://raw.githubusercontent.com/Kchase149/oclm-guide/main/AI-REBUILD/screenshots/desktop-05-tier-stop.jpg); your output must match them at 1440x900 and 390x844.

Rules: copy all visible text verbatim from index.html. Keep exact colors (#BD2333 red, #20325A navy, cream #f6eedb/#fbf6ea, ink #18120c), fonts (Schola self-hosted .otf, Epilogue from Google Fonts), sizes, CSS variables, breakpoints (600px etc.), timings (VSL_HOLD_MS = 8000), and links (Stripe deposit https://buy.stripe.com/aFaeVc13Q9Gj55E00oc7u0H, Cal.com https://cal.com/data-story/oc-light-and-magic, terms/refund/privacy/cookies pages). If your platform can host static files, the correct answer is to reproduce the repo files unchanged. If you must port to a framework (e.g. React), port the markup/CSS/JS literally, preserving class names and IDs.

Build in stages: Falcon 1 (static layout + copy + assets matching screenshots) → interactions → Falcon 9 (Three.js red book intro, Press play / Skip, SpaceX film, 8 s scroll lock then unlock, desktop film wash, star-tier Watch clips, Custom Film +$12,500 toggle & popup, tiers, Stripe, all motion).

Verification checklist — confirm each before finishing:
- [ ] Section order: intro book → SpaceX film → grass moment → Tesla Energy callout + Pearl's VSL → logo carousel → showreel → Worth the Stop $7,500 + $1,500/mo → Worth the Detour $25,000 → Worth the Journey $150,000 → Reserve your table (contact) → FAQs/footer.
- [ ] Skip to site works; Press play plays film, scroll locked 8 s then unlocked.
- [ ] Film wash only on desktop (min-width 768px & aspect ≥ 4/3).
- [ ] Each star "Watch" plays its star clip; VSL play/mute/sound controls work; only one video plays with sound at a time.
- [ ] "+ Add Custom Film upgrade (+$12,500)" toggles to "Added ✓"; "Add a Custom Film?" popup works.
- [ ] $2,000 deposit button opens the exact Stripe link; Book a Call opens Cal.com; policy links work.
- [ ] Logo carousel loops; geogrid Before → After shows.
- [ ] Mobile 390px and desktop 1440px match screenshots/; no console errors; no 404s; prefers-reduced-motion honored.
