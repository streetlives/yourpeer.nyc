# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

YourPeer.nyc is a Next.js web application for discovering 2,600+ free support services across NYC, built by [Streetlives](https://streetlives.nyc/). Users can search and filter services by category (shelters, food, clothing, healthcare, etc.) and view details on a Google Maps interface.

## Commands

```bash
# Development
npm run dev           # Start dev server with Turbopack
npm run build         # Production build
npm run start         # Start production server

# Code Quality (run all at once with npm run all-checks)
npm run lint          # ESLint
npm run check-types   # TypeScript (tsc --noEmit)
npm run check-format  # Prettier check
npm run format        # Prettier auto-fix
npm run check-translations  # Verify i18n translation keys

# Testing
npx playwright test               # Run all E2E tests
npx playwright test tests/foo.spec.ts  # Run a single test file
npx playwright test --ui          # Open Playwright UI
```

CI runs `check-types`, `check-format`, `lint`, and `check-translations` on every PR.

Security checks (PRs, pushes to `main` for CodeQL, and a weekly Monday schedule):

| Check                                                                     | Workflow                    | Blocks PRs?                                                                    |
| ------------------------------------------------------------------------- | --------------------------- | ------------------------------------------------------------------------------ |
| Dependency review: a PR that _adds_ a high/critical runtime vulnerability | `security-audit.yml`        | Yes                                                                            |
| `npm audit --omit=dev` report of all known production vulnerabilities     | `security-audit.yml`        | No (job summary + warning)                                                     |
| CodeQL for JS/TS and GitHub Actions                                       | `codeql.yml`                | No until made required in branch protection; alerts appear in the Security tab |
| Dependabot weekly npm + github-actions update PRs (minor/patch grouped)   | `.github/dependabot.yml`    | n/a                                                                            |
| Auto-merge of Dependabot npm and Snyk `snyk-fix-*` PRs                    | `dependency-auto-merge.yml` | n/a                                                                            |

`dependency-auto-merge.yml` runs whenever a PR's CI or Codex review finishes (with a daily 06:17 UTC run as a
fallback) and merges a dependency PR only when it touches nothing but `package.json`/`package-lock.json`, has no
major bump of a direct dependency, is up to date with `main`, all checks pass, and Codex approved its head commit.
Gates live in `scripts/dependency-auto-merge.mts`; run the workflow manually for a dry run, or label a PR
`no-auto-merge` to keep it for a human.

Existing vulnerabilities on `main` don't fail PRs, so the npm audit report is the backlog to work down.

## Architecture

### Routing (Next.js App Router)

The main URL structure is `/{category}` (e.g., `/shelters-housing`, `/food`, `/health-care`). Each category page uses **parallel routes** via Next.js intercepting route patterns:

```
src/app/[route]/
  @sidePanel/       # Results list panel
  @staticPage/      # Static content (about, etc.)
  layout.tsx        # Assembles the panels and renders the map
```

The map (`src/components/map.tsx`) is in the layout rather than a parallel route, so opening a location
only changes the active pin. Its pins come from `/api/map-pins/{list page path}?{filters}`, a server route
because the locations API needs credentials. React Query caches them by `getMapSearch()`
(`src/components/map-pins.ts`). A location's page reuses the last list's pins. The layout still remounts
when `[route]` changes (e.g. `/food` → `/locations/{slug}`), which recreates the map but reuses its pins.

Since the map stays mounted, `map.tsx` gets the user's position when the pathname changes. That also
sends the `geolocation` analytics event that custom-analytics counts by path, so every page must send it.

Location details are rendered as intercepted routes (modal-style overlay) at `/{category}/{locationSlug}`.

Valid categories are defined in `src/components/streetlives-api-service.ts` as `YourPeerCategory`.

### Data Flow

1. **Go-Getta API** is the primary backend (`NEXT_PUBLIC_GO_GETTA_PROD_URL`). All service/location data comes from here via `src/lib/streetlives-api-service.ts`.
2. **React Query** (`@tanstack/react-query`) manages server state for location lists, details, comments, and taxonomy.
3. **Zustand** manages client state — `useFilters` (filter panel + search state) and `useViewStore` (map/list toggle, persisted to localStorage).
4. URL search params are the source of truth for active filters; the `useFilters` store syncs with them.

### Key Files

- `src/lib/streetlives-api-service.ts` — All API calls to Go-Getta; start here for data questions
- `src/lib/store.ts` — Zustand stores (`useFilters`, `useViewStore`)
- `src/components/use-location-data.ts` — Main React Query hook for location list
- `src/app/[route]/layout.tsx` — Parallel route assembly
- `src/components/map.tsx` — Google Maps integration via `@vis.gl/react-google-maps`

### Testing

Tests live in `tests/` and use Playwright. A **mock API server** runs on port 4000 during tests (see `tests/mock-server/`); fixtures are in `tests/fixtures/`. The mock server intercepts Go-Getta API calls so tests don't need a real backend.

To add tests, follow the pattern in existing spec files — they use `page.goto()` with the mock server's base URL.

### Translation

Uses Google Translate API. Wrap user-visible strings in `<TranslatableText>` from `src/components/language-translation-provider.tsx`. Run `npm run check-translations` to validate all keys are present.

### Environment Variables

```
NEXT_PUBLIC_GO_GETTA_PROD_URL       # Backend API (local: http://localhost:3001)
NEXT_PUBLIC_GOOGLE_MAPS_API_KEY     # Google Maps
NEXT_PUBLIC_GOOGLE_CAPTCHA_SITE_KEY # reCAPTCHA v3
NEXT_PUBLIC_GOOGLE_TAG_MANAGER_API_KEY
GOOGLE_ANALYTICS_MEASUREMENT_ID
SLACK_WEBHOOK_URL                   # Report notifications → Slack
```

### Styling Conventions

- Tailwind CSS for all styling; use `clsx`/`tailwind-merge` via `cn()` from `src/lib/utils.ts` for conditional classes.
- Radix UI for accessible primitives (dialogs, dropdowns, popovers).
- Framer Motion for animations.
- Component variants use `class-variance-authority`.
