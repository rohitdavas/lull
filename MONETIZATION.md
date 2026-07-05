# Making ~€500/month from Lull

Goal: **€500/month**, from a *combination* of sources. The app stays free and can stay open source — giving it away is fine. The constraint that shapes everything: Lull is a **static, private, no-backend, no-account** reader. That's a feature, not a limitation — but it means the money has to come without betraying it.

This doc is the plan. The in-app paying support described in "What's built" is already wired up; the rest is accounts you create and a bit of hustle.

---

## The one hard truth

Money follows **users**. The app is the easy part; you already have it. €500/mo from a free reader means roughly **a few thousand engaged users** (donations/unlocks convert at ~0.5–1.5%) *or* **a few hundred paying supporters** (recurring). Either way, most of the work is **distribution**, not code. Budget your effort accordingly: ~20% product, ~80% getting it in front of the right people.

---

## Principles (don't break these)

- **Free core, forever.** The reader, EPUB, highlighting, voice — all free. Paywalling core would kill word-of-mouth, which is your only growth engine.
- **Calm asks.** No modals on launch, no nags mid-read. One gentle heart in the corner, one contextual ask when someone *finishes* a book (the moment they feel good). Wikipedia-style, not dark-pattern. Your brand is calm; asks that feel greedy cost more than they earn.
- **Honor system, not DRM.** Supporter perks unlock via a code, client-side, trivially bypassable — on purpose. It matches "your files are yours," and people who'd bypass it were never going to pay. The payers get a warm thank-you and some nice themes.
- **No tracking to sell.** Never the product.

---

## Revenue streams

| # | Stream | How | Setup effort | Realistic €/mo | Backend? |
|---|--------|-----|------|------|------|
| 1 | **One-time "coffee"** | Buy Me a Coffee / Ko-fi links, €3–5 | 30 min | €80–150 | no |
| 2 | **Recurring memberships** | GitHub Sponsors + Ko-fi/BMC monthly, €3–5/mo | 1 hr | €100–250 | no |
| 3 | **Supporter unlock** | Pay-what-you-want → code unlocks bonus themes/fonts | done in app | €40–100 | no |
| 4 | **Book affiliate** | "Find this book" → Bookshop.org / Kobo affiliate links (it's an EPUB reader!) | 2 hr | €30–120 | no |
| 5 | **Sponsorship slot** | One tasteful "Supported by ___" line for an aligned brand (privacy tools, e-ink, note apps) | ongoing | €0–200 | no |
| 6 | **Lull Sync (subscription)** | Optional encrypted cross-device sync, €2–3/mo | weeks | €150–500+ | **yes** |

Streams 1–5 need **no server**. Stream 6 is the one that can hit €500 *by itself* but needs a backend and ongoing cost — it's the phase-3 bet, not day one.

---

## The math (three ways to €500)

**A — Donations-led (no backend).** Needs an audience.
- 40 recurring members × €4/mo = €160
- 35 coffees/mo × €4 = €140
- Supporter unlocks: €60
- Affiliate: €80
- One small sponsor: €60
- **= €500/mo**, at roughly **8–15k monthly active users** (typical free-tool donate rates).

**B — Sponsor-led.** Faster if you can land it.
- 1–2 aligned sponsors (e-ink brand, privacy VPN, note-taking app) at €150–300/mo = €300–500
- Plus donations/affiliate topping up.
- Needs a "sponsor Lull" page + ~3–5k MAU to be worth their spend.

**C — Sync subscription (backend).** Most reliable recurring.
- **~180 subscribers × €3/mo = €540**. Churn-resistant because it's genuinely useful.
- Cost side: a small server / serverless + storage, ~€10–30/mo. Net still clears €500.
- This is the "real business" path if the app takes off.

Most likely reality: **A + a bit of B early**, evolving toward **C** if usage grows.

---

## Growth (the actual work)

You need eyeballs. Where Lull's audience lives:
- **Launch posts:** Show HN ("Show HN: Lull – a private, offline markdown & EPUB reader"), Product Hunt, r/selfhosted, r/privacy, r/androidapps (PWA angle), r/webdev, r/ebooks, r/ObsidianMD (wikilinks/callouts hook!), Lobsters, Indie Hackers.
- **Angle that sells:** "private, local, no account, reads your Obsidian markdown *and* EPUBs, works offline." The Obsidian + EPUB + privacy combo is the differentiator — lead with it.
- **SEO pages:** "read epub in browser", "private markdown reader", "obsidian markdown viewer online". Static, you already host static.
- **Content:** short posts/tweets showing the reading experience (highlighting, voice, sepia). Reading is visual — screenshots/gifs convert.
- **Retention → donations:** the more someone reads, the more likely they pay. Progress/resume + collections already drive retention. Good.

---

## Roadmap

- **Phase 1 — now (shipped in app):** heart button + support modal (Buy Me a Coffee / Ko-fi / GitHub Sponsors / Stripe), supporter unlock code, 3 supporter-only themes, one gentle "you finished — support?" ask. → Fill in your links (below) and launch.
- **Phase 2 — weeks:** book **affiliate** links in the reader for EPUBs; a `/support` landing/sponsor page; custom-font unlock for supporters; ship launch posts.
- **Phase 3 — if it grows:** **Lull Sync** — end-to-end-encrypted, opt-in, paid subscription (Stripe Billing + a tiny serverless sync store). The recurring engine.

---

## Setup checklist

1. Create accounts and paste the URLs into [`src/support.js`](src/support.js):
   - [ ] **Buy Me a Coffee** (`buymeacoffee.com`) — fastest one-time.
   - [ ] **Ko-fi** — one-time + monthly, low fees.
   - [ ] **GitHub Sponsors** — great for a dev/OSS audience, recurring.
   - [ ] *(optional)* **Stripe Payment Link** — a €3/mo subscription link, no code.
2. Decide your **supporter code(s)** in `src/support.js` (`SUPPORTER_CODES`) and show the code on your Buy Me a Coffee / Ko-fi *thank-you* message so payers can unlock the extras.
3. *(Phase 2)* Sign up for **Bookshop.org affiliate** (or Kobo) and add your tag.
4. Write the launch posts. Ship on a Tuesday morning (US). Reply to every comment.
5. Add a small "♥ Support" mention to the README and repo (GitHub `FUNDING.yml`) so the OSS crowd finds it.

**Reality check:** month 1 might be €20. That's normal. The combination compounds as the audience grows — keep the asks calm, keep shipping, keep posting.
