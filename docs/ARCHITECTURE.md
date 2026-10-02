# Bajaate Raho — Architecture & Code Quality Guidelines

## Overview
Bajaate Raho is a high-performance, client-side web and desktop audio workstation built with Next.js 15, Tailwind CSS 4, Web Audio API DSP, and Google Gemini.

---

## 1. File Size and Component Splitting Policy (U-06)
- **Soft Limit:** 600 lines per component file.
- **Hard Limit:** 1,000 lines for newly authored code.
- **Policy on Refactoring:** Avoid speculative mega-refactors. When modifying or extending existing features, isolate and extract sub-components into `components/<feature>/...` with explicitly typed props and no regression in behavior.
- **Dynamic Imports:** Heavy workspace views, dialogs, and full-screen player canvases are loaded dynamically via `next/dynamic` with `{ ssr: false }` to minimize first-load JavaScript below 250 kB.

---

## 2. Accessibility & Quality Constitution
- **Icon Buttons:** All icon-only buttons must include an explicit `aria-label` or `title` in sentence case describing the intended action (e.g. `aria-label="Play Next"`).
- **Interactive Elements:** Non-button clickable elements must specify an appropriate `role` (e.g. `role="group"` or `role="presentation"`).
- **Stable React Keys:** Lists never use raw array index keys. Use composite stable keys (`${id}:${index}` or unique composite properties).
- **Minimum Text Size:** Standardized to `--text-2xs: 0.6875rem` (11 px) via `@theme` utility `text-2xs`. Sub-11px font sizes are disallowed.
- **Pinch-Zoom:** Standard viewport configuration preserving `initialScale: 1` and `viewportFit: 'cover'`, with input focus zoom prevention via coarse-pointer CSS.

---

## 3. Client-Side AI & Key Security
- AI calls run client-side directly against Gemini API (`generativelanguage.googleapis.com`) using `appFetch` and user-provided API keys stored in IndexedDB.
- API keys are never logged to console or sent to any server origin; all logs are passed through `redactKey`.
- Failover logs and cooldown periods are managed in local store state with exponential backoff and rate-limit mitigation.
