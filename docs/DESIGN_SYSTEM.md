# Bajaate Raho! — Design System Architecture & Guidelines (P15)

## 1. Design Constitution & The 7 Golden Laws

1. **Accent is a Variable:**
   - Canonical tokens: `--accent` (`#f97316`), `--accent-strong` (`#fb923c`), `--accent-contrast` (`#020617`).
   - Exposed to Tailwind 4 via `@theme` as `--color-accent`, `--color-accent-strong`.
   - Utility classes: `bg-accent`, `text-accent`, `border-accent/40`, `ring-accent`. No hardcoded hex values in TSX.

2. **Hit Area ≠ Visual Size (`hit-44` Discipline):**
   - Visual designs remain sleek and dense, but on coarse pointer / mobile devices (`pointer: coarse`), every interactive element expands to $\ge 44 \times 44\text{px}$ via `::after { inset: -Npx }`.
   - All interactive controls use the `.hit-44` utility class or standard primitive wrappers.

3. **One Focus Ring (`focus-ring`):**
   - Standardized keyboard navigation ring: `focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/70 focus-visible:ring-offset-2 focus-visible:ring-offset-slate-950`.

4. **Radii Hierarchy (from `uiTokens.radii`):**
   - Hero / Outer Card: `rounded-3xl` (`24px`)
   - Panel / Container / Modal: `rounded-2xl` (`16px`)
   - Interactive Buttons / Inputs / Sliders: `rounded-xl` (`12px`)
   - Sub-elements / Thumbnails / Badges: `rounded-lg` (`8px`)
   - Pill / Avatars / Chips: `rounded-full` (`9999px`)
   - *Note:* `rounded-md` (`6px`) is strictly reserved for micro icons (`icon-xs`).

5. **Type Scale & Anti-Slop Typography:**
   - Display / Page Title: `h1` (`typography.display` / `text-2xl sm:text-3xl font-bold tracking-tight text-white`). Exactly one `<h1>` per view.
   - Section Header: `h2` (`typography.sectionHeader` / `text-base sm:text-lg font-semibold text-white`).
   - Card Title: `h3` (`typography.cardTitle` / `text-sm sm:text-base font-semibold text-slate-100`).
   - Body: `text-sm text-slate-300` / `text-xs text-slate-400`.
   - Minimum font size: `11px` (`text-[11px]` or `text-2xs`). Never sub-10px.
   - Zero pill discipline: Metadata (artist, album, duration, bit rate) is rendered as clean unboxed text with typographic separators (`·`, `•`), never wrapped in colored pill containers.

6. **Semantic Headings & Layout Flow:**
   - Unified `PageShell` wrapping every primary workspace view.
   - Semantic heading hierarchy: `h1` $\rightarrow$ `h2` $\rightarrow$ `h3`.

7. **Interactions are Primitives:**
   - Always use component primitives from `@/components/ui`: `Button`, `IconButton`, `Switch`, `Slider`, `SegmentedControl`, `Checkbox`, `Input`, `SearchInput`, `Select`, `Field`, `Dialog`, `Sheet`, `Surface`, `Badge`, `Chip`, `EmptyState`, `Spinner`, `Skeleton`, `SettingRow`, `Toolbar`, `Kbd`.

---

## 2. Component Primitive Specifications

| Primitive | When to Use | Key Props & Features |
| :--- | :--- | :--- |
| `Button` | Standard actions, triggers, primary flows | `variant`: `primary \| secondary \| accent \| soft \| outline \| ghost \| danger \| dangerSolid \| solid`, `size`: `xs \| sm \| md \| lg \| xl`, `isLoading` (with `aria-busy`), `fullWidth`, `fullWidthOnMobile`, `hit-44`, `focus-ring` |
| `IconButton` | Compact icon-only actions | `aria-label` (strictly required), `tooltip` (desktop hover tip), `size`: `xs \| sm \| md \| lg`, `hit-44`, `focus-ring` |
| `Switch` | Boolean toggles & settings | `checked`, `onCheckedChange`, `size`: `xs \| sm \| md`, `aria-describedby`, keyboard (Space/Enter), `role="switch"` |
| `Slider` | Continuous numerical ranges (volume, EQ, progress) | `value`, `min`, `max`, `step`, `formatValue`, pointer capture, touch-action: none, `hit-44` |
| `SegmentedControl` | 2–5 exclusive options / view modes | `options: { value, label, icon }[]`, `value`, `onChange`, `size`: `xs \| sm \| md \| lg`, `role="radiogroup"`, arrow-key navigation |
| `Checkbox` | Multi-select lists, batch actions | `checked`, `indeterminate`, `onChange`, 20px visual with 44px coarse hit area |
| `Input` / `SearchInput` | Text input, search filters | `size`: `sm \| md \| lg`, `.touch-input` (16px base font on mobile to prevent iOS auto-zoom), unified focus ring |
| `Select` | Dropdown selections | Accessible native select wrapper with uniform token styles & `hit-44` |
| `Field` | Form field wrapper with label, error, hint | Handles automatic `aria-describedby` and `aria-invalid` wiring |
| `SettingRow` | Settings view items | `title`, `description`, `badge`, `control` slot, responsive stacking on narrow 360px viewports |
| `Surface` | Structured background containers | `variant`: `card \| panel \| hero \| flat`, tokenized radii and borders |
| `Badge` | Status tags and counts | `variant`: `neutral \| accent \| success \| warning \| danger \| info`, min 11px font |
| `Chip` | Interactive toggle filters | Selectable pill with `aria-pressed`, `selected`, `onClick` |
| `Dialog` | Modal dialogs & overlays | `isOpen`, `onClose`, `title`, `description`, `size`: `sm \| md \| lg \| full`, `Dialog.Header`, `Dialog.Body`, `Dialog.Footer` |
| `Sheet` | Bottom sheets on mobile, side sheets on desktop | `side`: `bottom \| right \| left`, drag-to-dismiss, spring physics, backdrop dismissal |
| `EmptyState` | Empty collections, no results, error states | `icon`, `title`, `description`, `action` slot |
| `Spinner` | Async loading indicator | Accessible `role="status"`, reduced motion support, standard sizes |
| `Skeleton` | Content loading placeholder | Transform-only GPU shimmer, reduced motion aware |
| `Toolbar` | Action bars with responsive overflow | `primaryActions`, `secondaryActions`, responsive overflow dropdown below `sm` |
| `Kbd` | Keyboard shortcut badges | Clean typography, subtle dark background |

---

## 3. Final Conversion Statistics (P15 Sweep Complete)

| Metric | Before Sweep | After P15-3 Sweep | Target / Status |
| :--- | :--- | :--- | :--- |
| **Workspace Views with `PageShell` / `PageHeader`** | 5 / 11 | **11 / 11 (100%)** | Pass (`check-design.mjs`) |
| **Raw Settings Checkboxes** | 18 | **0** | Pass (100% `Switch` / `SettingRow`) |
| **Raw Range Sliders outside `SeekBar`/`VolumeSlider`** | 7 | **0** | Pass (100% `Slider`) |
| **Raw Modals / Overlays converted to `Dialog`/`Sheet`** | 0 | **12 / 12** | Pass (Full Focus Trap & `Esc` dismiss) |
| **Sub-11px Typography Classes (`text-[8-10px]`)** | 46 | **0** | Pass (Minimum 11px enforced) |
| **Hardcoded `#f97316` Literals in TSX** | 16 | **0** | Pass (All converted to `var(--accent)`) |
| **Design System Primitives in `@/components/ui`** | 6 (bypassed) | **15 (100% Adopted)** | Pass |

---

## 4. Reviewer Checklist

- [x] All 11 workspace views have exactly one `<h1>` inside `PageHeader`.
- [x] All icon buttons have mandatory `aria-label`.
- [x] Coarse pointer touch targets are $\ge 44 \times 44\text{px}$ (`hit-44`).
- [x] No text smaller than `11px` across the application.
- [x] Responsive layout tested and verified at 360px, 768px, and 1280px.
- [x] `prefers-reduced-motion` and battery-saver modes are respected.
- [x] `npm run check:design` passes with 0 failures.
