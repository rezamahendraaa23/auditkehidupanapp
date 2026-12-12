# Audit Kehidupan — Design System Master

> Synthesized from UI/UX Pro Max queries (mobile touch targets >= 48dp, 8px spacing, focus-not-obscured, accessible chart fallbacks) and verified against `DESIGN.md` + `antislop-human/contrast-check.py`.

## Touch, Safe-Area & Responsive Rules
- Minimum touch target: `48px x 48px` for primary actions and nav icons, `>= 44px` for secondary chips and icon buttons, minimum `8px` gap between adjacent touch targets.
- Bottom navigation dock: Floating compact pill (`height: 64px`) anchored above `env(safe-area-inset-bottom)` with generous page bottom padding (`pb-28`) so the final list item or button is never covered.
- Responsive container: Full-bleed mobile layout up to `520px`, smoothly centered elevated app frame on tablet/desktop (`max-w-[480px]` for mobile preview parity, expanding analytics cleanly on wider screens where appropriate) with zero horizontal overflow at `360px` and `375px`.
- Focus & keyboard: High-contrast `2px` focus-visible outline on all interactive elements in both dark and light mode; all modals/sheets close with `Escape`.
- Non-color status redundancy: Every budget status (`Aman`, `Hampir habis`, `Melebihi`, `Bebas`) pairs a semantic badge color with explicit Indonesian text and distinct icon glyph.
- Data states (R-27): Every data screen implements explicit Empty (with cause + 1 primary CTA), Loading (with descriptive status), and Error (with recovery action) states.
