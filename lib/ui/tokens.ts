/**
 * Centralized Design System Tokens for Bajaate Raho!
 * Enforces unified typography, spatial math, border-radii hierarchy,
 * and surface elevations across all components and views.
 */

export const uiTokens = {
  /**
   * Border Radius Mathematical Hierarchy
   * Formula: r_inner = r_outer - padding
   * Hero / Outer: 24px (rounded-3xl)
   * Containers / Panels: 16px (rounded-2xl)
   * Interactive (Buttons / Inputs): 12px (rounded-xl)
   * Sub-elements (Thumbnails / Badges): 8px (rounded-lg)
   * Circular / Full: 9999px (rounded-full)
   */
  radii: {
    hero: 'rounded-3xl',
    card: 'rounded-3xl',
    container: 'rounded-2xl',
    panel: 'rounded-2xl',
    interactive: 'rounded-xl',
    button: 'rounded-xl',
    input: 'rounded-xl',
    sub: 'rounded-lg',
    thumbnail: 'rounded-lg',
    pill: 'rounded-full',
    full: 'rounded-full',
  },

  /**
   * Strict Typographic Hierarchy
   * Refined Display: 24px - 40px (Hero / Prominent headers)
   * Section Header: 16px - 18px (Section titles)
   * Card Title: 13px - 14px (Song/Album titles)
   * Body Prose: 12px - 14px (Descriptions & instructions)
   * Quiet Metadata: 12px (Unboxed tags, genres, years)
   * Micro: 10px - 11px (Secondary timestamps, sub-counters)
   * Tabular Numerals: font-mono tabular-nums (All timers, plays, bitrates, BPMs)
   */
  typography: {
    display: 'text-2xl sm:text-4xl font-black tracking-tight text-white text-balance',
    displaySub: 'text-xs sm:text-sm text-slate-400 leading-relaxed',
    sectionHeader: 'text-base sm:text-lg font-bold tracking-tight text-white',
    sectionSub: 'text-xs text-slate-400',
    cardTitle: 'text-xs sm:text-sm font-bold text-white',
    cardSub: 'text-[11px] sm:text-xs text-slate-400',
    body: 'text-xs sm:text-sm text-slate-300 leading-relaxed',
    metadata: 'text-xs text-slate-400',
    micro: 'text-2xs sm:text-[11px] text-slate-500',
    tabularNum: 'font-mono tabular-nums',
    kicker: 'text-xs font-semibold text-orange-400 uppercase tracking-wider',
  },

  /**
   * Surfaces & Elevations
   */
  surfaces: {
    hero: 'rounded-3xl border border-slate-800/80 bg-gradient-to-br from-slate-900/90 via-slate-900/60 to-slate-950 p-5 sm:p-8 shadow-2xl backdrop-blur-md',
    card: 'rounded-3xl border border-slate-800/80 bg-slate-900/70 hover:bg-slate-900 p-3.5 sm:p-4 transition-all shadow-md',
    panel: 'rounded-3xl border border-slate-800/80 bg-slate-900/60 p-4 sm:p-5 shadow-xl',
    glassDock: 'rounded-2xl border border-orange-500/40 bg-slate-950/95 p-2 sm:px-3.5 sm:py-2.5 shadow-2xl shadow-black/80 backdrop-blur-xl ring-1 ring-white/10',
    tableContainer: 'rounded-3xl border border-slate-800/80 bg-slate-900/60 overflow-hidden shadow-xl',
    emptyState: 'rounded-3xl border border-dashed border-slate-800 bg-slate-900/30 py-16 px-6 text-center space-y-4',
  },

  /**
   * Spacing & Grid Padding
   */
  spacing: {
    sectionGap: 'space-y-6',
    gridGap: 'gap-3.5 sm:gap-4',
    itemGap: 'gap-2 sm:gap-2.5',
    containerPadding: 'p-4 sm:p-6 lg:p-8',
    cardPadding: 'p-3.5 sm:p-4',
  },

  /**
   * Input Fields & Form Controls
   */
  inputs: {
    search: 'w-full rounded-2xl border border-slate-800 bg-slate-900/80 pl-10 pr-9 py-2.5 text-xs sm:text-sm text-white placeholder-slate-500 focus:border-orange-500/60 focus:outline-none focus:ring-1 focus:ring-orange-500/30 transition-all',
    compactSearch: 'w-full rounded-xl border border-slate-800 bg-slate-900/80 pl-8 pr-7 py-1.5 text-xs text-white placeholder-slate-500 focus:border-orange-500/60 focus:outline-none transition-all',
    select: 'rounded-xl border border-slate-800 bg-slate-900/80 px-3 py-1.5 text-xs text-slate-300 font-semibold focus:outline-none cursor-pointer',
    checkbox: 'rounded border-slate-700 text-orange-500 focus:ring-0 cursor-pointer shrink-0',
  },

  /**
   * Transitions & Animation Timing
   */
  transitions: {
    default: 'transition-all duration-200 ease-out',
    fast: 'transition-all duration-150 ease-out',
    activeScale: 'active:scale-95 transition-transform',
  },

  /**
   * Canonical Z-Index Hierarchy (T15.10)
   */
  zIndex: {
    sticky: 'z-30',
    dock: 'z-40',
    player: 'z-45',
    sheet: 'z-55',
    modal: 'z-60',
    popover: 'z-70',
    toast: 'z-80',
  },

  /**
   * Accent & Focus Token Helpers (T15.1)
   */
  accent: {
    bg: 'bg-orange-500 hover:bg-orange-400',
    text: 'text-orange-400',
    border: 'border-orange-500/40',
    surface: 'bg-orange-500/15',
    focusRing: 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 focus-visible:ring-offset-2 focus-visible:ring-offset-slate-950',
  },

  /**
   * Standardized PageShell & PageHeader Layout Tokens (T15.3 / T15.5)
   */
  layout: {
    pageShell: 'w-full space-y-6 pb-20 select-none',
    pageHeaderDefault: 'flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-2xl border border-slate-800/80 bg-slate-900/50 p-4 sm:p-5 shadow-lg backdrop-blur-md',
    pageHeaderHero: 'relative overflow-hidden rounded-3xl border border-slate-800/90 bg-gradient-to-br from-slate-900/95 via-slate-900/75 to-slate-950 p-5 sm:p-7 shadow-2xl backdrop-blur-xl',
    pageHeaderCompact: 'flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-800/80 bg-slate-900/60 p-3 sm:px-4 sm:py-3 shadow-md backdrop-blur-md',
  },
} as const;

export type UiTokens = typeof uiTokens;
