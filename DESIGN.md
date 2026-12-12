# DESIGN.md — Audit Kehidupan

## Design Read
Reading this as: offline-first personal finance Android application and companion Google Apps Script web dashboard for an individual user, in a sharp Obsidian Monochrome fintech visual language (default Dark Obsidian, full Crisp Light toggle), dial **ENERGY 2 / RHYTHM 3 / MOTION 2**.

## Liveliness Dials & Levers
- **ENERGY 2 (Balanced, crisp authority)**: Bold tabular numerals and high-contrast monochrome hero containers create immediate scannability without neon hype or generic gradients.
- **RHYTHM 3 (Varied composition)**: Each screen uses a purpose-built structure rather than repeating uniform cards:
  - *Ringkasan*: High-contrast remaining-balance fill slab -> 2-column asymmetric analytics pair (Daily Safe Spend + Cashflow) -> Full-width period trend curve -> Proportional category treemap + multi-period savings rate -> Narrative audit advice cards.
  - *Anggaran*: Segmented switcher (Kategori / Tagihan / Tabungan) with stacked overlapping pass cards for bills and savings goals vs structured quota progress list for categories.
  - *Kalender*: Interactive spending intensity calendar grid -> 3-column summary metric strip -> Selected day transaction breakdown.
  - *Riwayat*: Sticky search + horizontal filter chips -> Chronologically grouped date sections with daily subtotals.
- **MOTION 2 (Purposeful transitions)**: Sheet slide-up (240ms cubic-bezier), progress bar smooth fill on period switch (320ms), subtle active press feedback (100ms), all respecting `prefers-reduced-motion: reduce`. Zero endless pulses or decorative loops.
- **One Focal Point per Screen**:
  - *Ringkasan*: The High-Contrast Remaining Balance Fill Slab (Sisa Dana Periode & hari menuju gajian).
  - *Anggaran*: Total budget utilization / total remaining bills / total savings collected hero card.
  - *Kalender*: Tappable daily intensity grid highlighting the selected date.
  - *Riwayat*: Chronological transaction feed with immediate search/filter control.
- **One Deliberate Accent**: Monochrome inversion (crisp white surface on obsidian in dark mode, deep obsidian surface on off-white in light mode) acts as the primary structural accent; chromatic color is reserved strictly for category pass identity, semantic status (Aman / Hampir habis / Melebihi), and chart series differentiation.
- **Identity Motif**: Subtle topographic contour wave texture (3.5% opacity in dark mode, 4% in light mode) on the canvas background paired with the crisp geometric **AK** audit-wave monogram and full-width high-contrast fill progress slabs.

## Typography (R-06 Reason)
- **Display & Numerals**: `Outfit` (bundled offline via `@fontsource-variable/outfit`) with `font-variant-numeric: tabular-nums`. Chosen for tight geometric clarity on large Rupiah amounts and headings so digits align cleanly in vertical columns.
- **Body & Indonesian Copy**: `Plus Jakarta Sans` (bundled offline via `@fontsource-variable/plus-jakarta-sans`). Chosen for balanced x-height and crisp legibility on Indonesian labels, narrative audit advice, and compact mobile controls. Neither typeface is an AI default pick, and both are bundled locally so the offline Android APK never degrades to system fallback fonts.

## Verified Dual-Theme Color Palette (R-01, R-21, R-25, R-29, R-34)
Every pairing below was verified with `antislop-human/contrast-check.py` (minimum 4.5:1 normal text, 3.0:1 large text/UI boundaries):

### Dark Mode (Obsidian Default)
- Canvas: `#09090B` | Primary text `#F5F5F7` (18.27:1 PASS)
- Surface card: `#141418` | Secondary text `#A1A1AA` (7.17:1 PASS) | Muted text `#94949E` (6.11:1 PASS)
- Elevated control surface: `#1D1D23` | Border subtle `#27272F` | Border strong `#3F3F4A`
- Hero Fill Slab (focal point): `#F4F4F6` background with `#09090B` text (18.11:1 PASS)
- Status pills:
  - Aman: `#34D399` on `#0D261E` (8.32:1 PASS)
  - Hampir habis: `#FBBF24` on `#291F08` (9.72:1 PASS)
  - Melebihi: `#FB7185` on `#2E1016` (6.49:1 PASS)

### Light Mode (Crisp Off-White + Deep Obsidian Hero)
- Canvas: `#F4F5F7` | Primary text `#111318` (17.03:1 PASS) | Muted text `#595F6D` (5.86:1 PASS)
- Surface card: `#FFFFFF` | Secondary text `#4B505C` (8.07:1 PASS)
- Elevated control surface: `#EBECEF` | Border subtle `#E2E4EA` | Border strong `#C5C9D4`
- Hero Card (focal point): `#111318` background with `#FFFFFF` text (18.8:1 PASS)
- Status pills:
  - Aman: `#047857` on `#E6F6EF` (4.91:1 PASS)
  - Hampir habis: `#92400E` on `#FEF3C7` (6.37:1 PASS)
  - Melebihi: `#BE123C` on `#FFE4E6` (5.24:1 PASS)

### Stacked Pass Card Colors (Bills & Savings Goals — White text `#FFFFFF` verified >= 4.5:1)
- Forest Emerald `#157A4C` (5.36:1)
- Deep Crimson `#B82535` (6.26:1)
- Cobalt Blue `#1958B8` (6.71:1)
- Burnt Terracotta `#B34B1D` (5.33:1)
- Deep Teal `#0F6E7A` (5.95:1)
- Plum Berry `#8F2D5E` (7.76:1)
- Slate Charcoal `#2B2E38` (13.54:1)

## Purpose-Gate Decisions (R-31)
- **Subtle contour canvas pattern (R-07)**: Directly grounds the Audit Kehidupan visual motif inspired by the user's dark & light reference screens, adding quiet tactile depth without gridlines or noise clutter.
- **Custom geometric SVG icons (R-04)**: Dedicated 24x24 icon set with consistent 1.9px rounded-square geometry tailored to personal finance (no generic sparkle/robot glyphs, no emoji icons, no copy-pasted thin Lucide template look).
- **Border radius hierarchy (R-11)**: Deliberate 3-step radius scale (`24px` hero/stacked pass cards, `18px` standard cards/sheets, `12px` inputs/buttons, `999px` strictly for compact status pills and the floating nav shell).
- **Selective elevation & glass (R-10, R-12)**: Cards sit flat with hairline borders; backdrop blur is strictly capped at 1 surface (the floating bottom navigation dock) so content stays crisp and foreground separation stays legible.
- **Zero bank/cash fields**: Explicitly excluded by the user to keep expense logging effortless in 2-3 taps.
- **App icon (R-23)**: Approved geometric monochrome monogram "AK" with an embedded horizontal audit signal pulse line.
