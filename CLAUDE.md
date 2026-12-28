# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Overview

This is an Astro-based personal portfolio website for Tirth Shroff, deployed to GitHub Pages via GitHub Actions and served from the custom domain `tirthshroff.com`. It's a single page (`/`) presented as a fake retro-futurist operating system ("TIRTH.OS"): a status bar, a dock that swaps between seven full-screen "screens", a companion widget, and a boot overlay. There is no client-side framework runtime — Astro ships static HTML/CSS plus two small TypeScript modules: `src/scripts/os.ts` for the shell and `src/scripts/contact.ts` for the contact form.

## Development

- `npm install` — install dependencies. Runtime: `astro` plus two self-hosted font packages (`@fontsource-variable/space-grotesk`, `@fontsource-variable/jetbrains-mono`). Dev-only: `@playwright/test`, `typescript`, `@astrojs/check`, `@types/node`, `@playwright/mcp`.
- `npm run dev` — start the local dev server.
- `npm run build` — produce the production build in `dist/`.
- `npm run preview` — serve the production build locally to sanity-check before pushing.
- `npm run check` — type-check with `astro check`.
- `npm test` — Playwright tests in `tests/`. They build the site and run against that production build at three sizes: `desktop` and `android` (Chromium) and `iphone` (WebKit). Run one with `npm test -- --project desktop`. `phone.spec.ts` and `desktop.spec.ts` only run at their own sizes.

`@playwright/test` is pinned to an exact version because each version needs its own browser build. After bumping it, run `npx playwright install chromium webkit`. Import `test` from `tests/fixtures.ts`, not from `@playwright/test`: the fixture blocks outside requests, so test runs never count as visits in the analytics.

Node `>=22.12.0` is required (`engines` in `package.json`).

Pushing to `master` triggers `.github/workflows/deploy.yml`, which builds via `withastro/action@v3` and deploys with `actions/deploy-pages@v4` (Actions-based deploy, not the legacy branch-based build). The deploy waits for `.github/workflows/test.yml` (type check plus tests), which also runs on every pull request.

## Analytics

Traffic is measured with Cloudflare Web Analytics, via the beacon `<script>` in `BaseLayout.astro`. **Do not remove it in favor of Cloudflare's "automatic injection" setting.** Cloudflare performs that injection by rewriting HTML as it passes through its proxy, and this domain's DNS records are DNS-only (grey cloud) — requests resolve straight to GitHub Pages, so Cloudflare never sees the HTML. The site was configured for automatic injection for a while and recorded zero pageviews as a result.

Consequences worth knowing:

- Numbers live under **Analytics → Web Analytics** in the Cloudflare dashboard. The main Traffic dashboard will show 0 forever while the domain is DNS-only; that's expected, not a bug.
- Because measurement is client-side JS, ad blockers hide some share of visits.
- Turning on the orange cloud would fix both, but GitHub Pages certificate renewal needs care behind the proxy (use SSL/TLS mode Full (strict)). The manual beacon keeps working either way.

## Contact form

**EMAIL ME** on the Contact screen opens `ContactDialog.astro`, driven by `src/scripts/contact.ts`. It posts to a separate Cloudflare Worker, `workers/contact/` (live at `api.tirthshroff.com/contact`), which emails Tirth from `hello@tirthshroff.com`.

- **The destination address must never appear in this public repo**, or in any Worker response or log. It lives only in the Worker's `CONTACT_TO` secret, and `tests/worker.spec.ts` checks that failures don't leak it.
- The Worker is **not** deployed by GitHub Actions. After changing `workers/contact/src/index.ts`, run `npx wrangler deploy` in `workers/contact/`. Secrets (`CONTACT_TO`, `TURNSTILE_SECRET`) are kept across deploys; set them with `npx wrangler secret put`.
- Spam protection is Cloudflare Turnstile (checked by the Worker) plus three attempts a minute per visitor. The Turnstile widget only accepts `tirthshroff.com`, and the Worker only accepts that origin, so real sending can't be tried from localhost.
- `src/scripts/email.ts` decides what the page accepts as an email address. Keep it at least as strict as the Worker's own pattern; `tests/worker.spec.ts` compares them.
- `email.ts` also spots likely typos (`gmial.com`) and the page offers a one-tap fix, which never blocks sending. The Worker looks up the domain's DNS and answers `invalid_domain` only when it definitely can't receive email. If the lookup fails, the message goes through. Neither can tell whether a mailbox exists. `example.com` declares that it takes no email, so it is refused on the live form.
- Replying from Tirth's normal inbox shows the visitor the real address. The form itself never does.
- `CONTACT_TO` must stay a verified destination address in Cloudflare Email Routing; sending to it is free only because of that.

## Architecture

- `src/pages/index.astro` — composes the OS shell: `StatusBar`, `DockNav`, the seven screens from `src/components/os/screens/` (`Home`, `About`, `Skills`, `Projects`, `Work`, `Education`, `Contact`), then `CompanionWidget`, `ContactDialog`, `GlitchOverlay`, and `BootOverlay` — all wrapped in `src/layouts/BaseLayout.astro`.
- `src/layouts/BaseLayout.astro` — handles `<head>` (meta description, Open Graph/Twitter tags, favicon, apple-touch-icon) and imports `global.css` plus the two font packages. Fonts are **self-hosted through npm**; there are no Google Fonts or Font Awesome CDN links, and no Bootstrap, jQuery, or Popper. It also carries the Cloudflare Web Analytics beacon, gated behind `import.meta.env.PROD` so local dev doesn't report pageviews.
- `src/scripts/os.ts` — all client-side behavior except the contact form (`contact.ts`) in one module, imported once from `BaseLayout`: hash-driven screen switching (dock items and in-page buttons are plain `<a href="#work">` links, and a `hashchange` listener shows the matching screen, so Back, refresh and shared links work), the typed-role rotator, the boot sequence, companion messages/quips, and a Konami-code easter egg. Checks `prefers-reduced-motion` up front and degrades accordingly.
- `src/content.config.ts` — two content collections backed by markdown, using Astro's `glob` loader:
  - `projects` (`src/content/projects/*.md`) — required: `title`, `order`. Optional: `repoUrl` (leave it out while the repo is private, and the card drops its CODE link), `liveUrl`, `image`, `stack` (string array), `summary`. Plus `featured` and `inProgress` (booleans, default `false`; `inProgress` puts an "IN PROGRESS" label on the card).
  - `work` (`src/content/work/*.md`) — required: `company`, `role`, `dates`, `order`. Optional: `image`. Plus `tier` (`'primary' | 'compact' | 'hidden'`, defaults to `'compact'`).

  How these actually render is non-obvious and worth reading before editing content:
  - `Projects.astro` renders **only `featured: true` entries** as cards, built from `image`, `stack`, and `summary`. Every non-featured entry is collapsed into a single trailing line (`+ Name, Name → full archive on GitHub`). **Project markdown bodies are never rendered** — the visible card copy comes from the `summary` frontmatter field, so bullets in the body are effectively notes-to-self.
  - `Work.astro` renders the single `tier: 'primary'` entry as a full block including its markdown body (via `render()`). `tier: 'compact'` entries render as a one-line `company · role · dates` row **with no body**. `tier: 'hidden'` renders nothing at all. The work `image` field is currently not rendered by anything.
- `src/data/site.ts` — site-wide constants: name, title, description, tagline, social links, about bio paragraphs + image, the education block (school, dates, degree, `gradImage`, `resumePath`), `githubReposUrl`, and `copyrightYear`. Single source of truth so screens don't duplicate the GitHub/LinkedIn URLs.
- `src/data/education.ts` — the `semesters` array (`term`, optional `note`, `courses`) powering the coursework timeline on the Education screen.
- `src/data/os.ts` — the OS-flavored content: `homeStats` (tenure is computed at build time from a `JOIN_DATE` constant, so it self-updates), `typedRoles`, `bootLines`, companion messages/quips, and `KONAMI_CODE`.
- `src/data/skills.ts` — the three skills categories (Frontend & 3D; Backend, Data & AI; Leadership & Delivery) as a typed array. Note: each category carries an `icon` field holding Font Awesome classes that **nothing reads** — `Skills.astro` renders numbered labels and tag pills instead, and no Font Awesome stylesheet is loaded. It's a dead field left over from the previous design.
- `src/styles/global.css` — all styling (~1,200 lines), no CSS framework. The dark neon theme is defined once as custom properties in `:root`: `--bg-void` (`#060a12`), `--text` (`#e8f1f8`), accents `--cyan` (`#5ee6ff`) / `--pink` (`#ff7ec0`) / `--purple` (`#a78bfa`), plus panel/border tokens and layout constants (`--dock-width`, `--statusbar-height`). The main layout breakpoint is `max-width: 899px` (desktop-first). Three more blocks cover the iPhone Duo and similar sizes: 600–899px wide (two columns), up to 480px tall (phones held sideways), and 900–1100px wide but at most 700px tall (tightened desktop layout). A shared "compact" query, repeated in `os.ts`, moves the companion avatar into the status bar so it never covers content and gives buttons 44px touch targets. These sit alongside `prefers-reduced-motion` and `(hover: hover)` queries.
- `public/images/`, `public/resume/`, `public/favicon.ico`, `public/CNAME` — static assets served verbatim at the same paths. Reference them in components via `` `${import.meta.env.BASE_URL}images/...` `` rather than hardcoding a leading `/`, so the base stays configurable in one place.
- `astro.config.mjs` — sets `site: 'https://tirthshroff.com'` and `base: '/'`. The site is served from the apex custom domain (declared in `public/CNAME`), **not** from a `github.io/portfolio` project path, so there is no path prefix in production and `import.meta.env.BASE_URL` resolves to `/`.

## Adding a new project entry

Add a markdown file to `src/content/projects/` with `title`, `order`, and (if the repo is public) `repoUrl` in frontmatter, and put the screenshot in `public/images/`.

To make it appear as a card, set `featured: true` and fill in `summary` (the description shown on the card), `stack` (rendered as the card's tag line), and `image`. Without `featured: true` the project only shows up as a name in the archive line at the bottom of the screen. Body bullets are optional and are not displayed. `Projects.astro` picks the file up automatically — no component editing required.

## Adding a new work entry

Same pattern in `src/content/work/`: `company`, `role`, `dates`, and `order`, plus `tier`.

`tier` decides the treatment: `primary` is the single highlighted role and is the **only** one whose markdown body is rendered (keep exactly one), `compact` produces a one-line entry in the past-roles list with the body ignored, and `hidden` keeps the entry in the repo without rendering it. Omitting `tier` defaults to `compact`.
