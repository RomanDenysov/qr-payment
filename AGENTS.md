# AGENTS.md

This file provides guidance to AI coding agents when working with code in this repository.

## Project Overview

QR Platby - A free online QR code generator for bank payments supporting PAY bySquare (Slovak), SPAYD (Czech), and EPC QR (EU SEPA). Users enter payment details (IBAN, amount, symbols) and generate QR codes scannable by banking apps. Amount is optional. All data is stored locally in the browser.

## Commands

```bash
# Development
bun dev                    # Start dev server
bun run build              # Production build (NOT `bun build` — that's bun's bundler)
bun start                  # Start production server

# Code Quality (Biome/Ultracite)
bun x ultracite fix        # Auto-fix formatting and linting issues
bun x ultracite check      # Check for issues without fixing

# Tests
bun run test               # Unit tests (*.test.ts beside the module)
bun run build && bun run test:e2e  # Playwright (e2e/*.e2e.ts) against the production build, port 3103
```

`bun run test:e2e generator` runs the matching files. A machine without the browser needs `bunx playwright install chromium` once. The build and the E2E server need `TELEGRAM_BOT_TOKEN` and `TELEGRAM_CHAT_ID`; any value does (the Playwright config sets them for its server).

## Tech Stack

- **Framework**: Next.js 16 with App Router, React 19 with compiler
- **Runtime**: Bun
- **Styling**: Tailwind CSS v4, shadcn/ui (base-lyra style), Tabler icons
- **Forms**: the payment form is controlled inputs over the draft store, validated with Zod; react-hook-form remains only in the docs try-it form
- **State**: Zustand. History, the draft being edited (with its invoice), the invoice supplier profile and QR designs persist to IndexedDB through Dexie (`features/storage/`); small preferences stay in localStorage
- **QR Generation**: bysquare library + qrcode canvas rendering
- **Bulk Export**: jsPDF (PDF), manual ZIP (STORE method), PapaParse (CSV)
- **Invoice PDF**: jsPDF (dynamic import) with Geist TTFs from `public/fonts/` embedded for Slovak and Czech diacritics
- **Offline**: Serwist service worker (`worker/sw.ts`, built by `app/serwist/[path]/route.ts`); backup to a JSON file (`features/backup/`)
- **Toasts**: Sonner
- **Themes**: next-themes
- **Analytics**: @vercel/analytics
- **i18n**: next-intl with `[locale]` routing — locales: sk, en, cs

## Architecture

```
app/                      # Next.js App Router pages
  [locale]/               # Locale-segmented routes
  api/v1/qr/route.ts      # QR generation REST API (POST + GET docs)
  serwist/[path]/route.ts # Builds the service worker at build time: precache list, offline pages, build version
worker/sw.ts              # The service worker (Serwist), type-checked with worker/tsconfig.json
components/               # Reusable UI components
  ui/                     # shadcn Base UI primitives
features/api/             # API card component (homepage)
features/payment/         # Payment feature module
  components/             # Payment-specific components: payment-form-card (the form), iban-field, optional-fields, undo-buttons, qr-preview-card, mobile-qr
  format.ts               # Payment format types & labels (bysquare, epc, spayd)
  schema.ts               # Zod validation schema
  field-rules.ts          # What each payment field may hold (limits, predicates, cents rounding, FIELD_FORMATS): one source for the form, the API, CSV, share links and WebMCP. No zod, no ibantools (parse-iban.ts has the IBAN check)
  store.ts                # Zustand store (history, deduplication, saveToHistory); format/currency prefs in localStorage (qrPayments.prefs.v1)
  draft.ts                # Draft type, empty payment, helpers (toPaymentData, currencyForFormat)
  draft-store.ts          # The payment being edited: one draft read by the form, the QR preview and /studio, saved to IndexedDB. It only carries an invoice; nothing in features/payment imports features/invoice (schema.ts takes one type)
  form-fields.ts          # Pure rules of the form: optional fields shown or offered, suggestion fields, the format a link asks for (bun test alongside)
  use-optional-extras.ts, use-entry-format.ts, use-error-report.ts # The form's effects: optional fields, formats from outside the form, validation analytics
  use-draft-status.ts     # Zod validation of the draft: errors, errors to show (touched fields), missing required fields
  use-live-qr.ts          # Draws the QR from the draft and the design as they change; hides it while the draft is invalid. Loads the renderer and encoders (bysquare, lzma, SPAYD) lazily, on idle
  qr-delivery.ts          # qr_generated + stats ping when a QR leaves the page, qr_valid, saving the draft to history
  undo.ts                 # Undo/redo stack over the draft and the design, Ctrl+Z shortcuts
  qr-generator.ts         # QR code generation with canvas overlay
  qr-payload.ts           # QR payload builder (rounds the amount to cents, upper-cases the BIC, dispatches to format encoders)
  epc-encoder.ts          # EPC QR payload encoder (EU SEPA)
  spayd-encoder.ts        # SPAYD payload encoder (Czech standard)
  share-link.ts           # Compact base64url share link encode/decode
  optional-fields.ts      # Per-format optional fields config (due date, invoice ID, BIC, reference, purpose code, instant payment)
  standing-order.ts       # PAY by square standing order: periodicity list, spec letter codes ("m", not "Monthly"), weekday vs day-of-month
  optional-fields-store.ts # Zustand store of opted-in optional fields per format (qrPayments.optionalFields.v1)
  resize-qr.ts            # `resizePngDataUrl` (download path) + `resizePngToBlob` (copy/share path) - canvas resize honoring customizer.downloadSize
  qr-shared.ts            # Shared QR primitives - `loadImage`, `getEyeStyles`, `getLogoSrc`, font/size maps
features/bulk/            # Bulk QR generation from CSV
  bulk-generator.ts       # Batch QR generation with progress
  csv-parser.ts           # CSV parsing and validation (PapaParse): delimiter and encoding, format from the columns, currency per row
  parse-amount.ts         # Spreadsheet amounts ("1 234,50 €"); an ambiguous one ("1.234") is a row error, never a guess
  export-pdf.ts           # A4 PDF export (jsPDF, 2x3 grid)
  export-zip.ts           # ZIP export (zero-dep STORE method)
  store.ts                # Zustand store for bulk state
features/customizer/      # Unified QR customizer (home sheet + /studio page)
  store.ts                # Zustand config + templates store (persisted in IndexedDB, max 30 templates)
  types.ts                # CustomizerConfig, Fill, FrameConfig, OverlayPosition
  renderer.ts             # renderCustomizerQR (gradients, position overlays, frame compositor)
  export-vector.ts        # renderCustomizerSVG (same design as SVG markup) + downloadQrSvg / downloadQrPdf (A4 print page)
  compress-logo.ts        # Logo compression for QR overlay
  branding-bridge.ts      # customizerToBranding helper for bulk/share/api callsites
  contrast.ts             # WCAG luminance + getContrastRatio + isValidHex
  ecc.ts                  # resolveErrorCorrectionLevel (H|M only), SAFE_LOGO_PCT_BY_ECC, ECC_CONTRAST_THRESHOLD
  guardrails.ts           # checkGuardrails (logo cap, low contrast, weak gradient) for live customizer feedback
  scannability.ts         # validateScannability (jsQR round-trip; jsqr is dynamic-imported)
  components/             # Shared customizer UI (color/dot/text/logo/frame controls + sheet + templates)
features/studio/          # /studio page; render-and-scan.ts holds the renderer and the jsQR scan check, loaded after the page
features/reader/          # Payment QR reader page (/citacka-qr-platby)
  decode-payload.ts       # QR text -> PaymentFormData for bysquare, SPAYD, EPC, with warnings (bun test alongside)
  read-qr-image.ts        # Image file -> QR text via jsQR (dynamic import)
features/storage/         # IndexedDB persistence (Dexie)
  db.ts                   # Schema: payments, drafts (the draft), designs, assets (logos by SHA-256), meta; v2 adds profiles (the invoice supplier)
  persistence.ts          # Opens the database and connects each store to its slice; stores import it lazily and pass themselves in. Tells other tabs (BroadcastChannel) when a slice changed
  slice-sync.ts           # connectSlice: loads a slice into its store, writes changes back, reads again what another tab changed. The store is replaced only when the slice's `content` differs (bun test alongside)
  save-status.ts          # Which slice last failed to save, why (quota, unavailable, error) and when it recovered: useSaveProblem, useSaveFailure. `components/save-problem-notice.tsx` in the layout tells the user while a problem lasts
  persist.ts              # navigator.storage.persist() after an invoice PDF, a pin, a backup, or in the installed app
  import-local-storage.ts # One-time import of qrPayments.v1, qrCustomizer.v1 and the older studio/branding keys
  row-merge.ts            # Three-way row write shared by history and templates: writes only rows changed here, keeps another tab's copy of a row this page did not touch (also through a second save before the reload), never brings back a row another tab deleted, and does not delete a row another tab changed since
  payment-storage.ts      # History rows, never the QR image, through row-merge (adoptPayments records what the store took in); Clear history bumps `historyClears`, which deletes every row, unseen ones too
  design-storage.ts       # Current design and templates through row-merge (adoptDesigns), logos moved to assets and dropped when no stored design uses them
  draft-storage.ts        # The draft row; reads rows from before the draft store as unlinked drafts
  profile-storage.ts      # The invoice supplier profile (one row) and the last issued invoice number (meta, only moves forward)
features/invoice/         # "Vystaviť faktúru": the generator's invoice mode (non-VAT-payers, SK/CZ)
  types.ts                # Invoice, Supplier, Customer, InvoiceItem
  invoice.ts              # Pure rules: numbering, totals in cents, VS, format by payer country, the payment an invoice derives, vatBlock, invoiceProblems (bun test alongside)
  invoice-draft.ts        # Puts an invoice into the draft and changes it: setMode, updateInvoice, chooseInvoiceFormat, startNewInvoice, copyInvoice, openFromHistory, issueInvoice; keeps the supplier profile in step with the draft (bun test alongside)
  invoice-updates.ts      # Edits of one part of the invoice, for the form
  form-rules.ts           # Pure rules of the form: who the customer is, a complete supplier, a number already taken (bun test alongside)
  labels.ts               # Printed labels in sk/cs/en (the invoice's language, not the UI's) and number/date formatting
  invoice-document.ts     # What the invoice says, laid out once for both the preview and the PDF
  invoice-pdf.ts          # jsPDF A4 with embedded Geist and the QR at 38 mm
  download-invoice.ts     # Builds and saves the PDF (generator and history re-download)
  sample.ts               # A made-up complete invoice for "Pozrieť vzorovú faktúru": never touches the draft, history or the profile
  profile-store.ts        # Zustand store of the supplier profile, persisted in IndexedDB
  components/             # generator.tsx (mode switch, heading, form/panel switch), invoice-form with a file per section (supplier-, customer-, details-, items-, payment-section), invoice-panel, invoice-preview
features/history/         # Full history page (/historia, cs /historie, en /history), not indexed
  history-list.ts         # Pure: order (pinned first), search and filters, selection, whether an invoice prints again (bun test alongside)
  components/history-table.tsx # The page's table: filter, selection and delete state; history-filters, selection-bar (CSV export, bulk delete), history-row, use-entry-actions (open, copy, PDF, pin)
  history-csv.ts          # Selected entries as CSV for a spreadsheet (formulae escaped)
features/backup/          # Backup file on the history page: history with invoices, designs, the invoice supplier
  backup.ts               # File format (Zod), createBackup, parseBackup, mergeBackup (bun test alongside)
  components/backup-actions.tsx # "Uložiť zálohu" / "Načítať zálohu" and the date of the last backup (localStorage)
features/stats/           # Usage counters (client island reading /api/v1/stats)
features/feedback/        # Feature request / feedback module
features/faq/             # FAQ data (translated)
features/docs/            # API docs page components
features/webmcp/          # Web MCP server provider
i18n/                     # next-intl config (routing, navigation, request)
  client-messages.ts      # Which message namespaces reach the client provider: server-only ones stay out, page-only ones (Docs, Backup) go in a nested provider on their page
lib/api/                  # API utilities
  rate-limiter.ts         # Upstash Redis rate limiting (sliding window)
  qr-schema.ts            # Zod schema + TypeScript types for API
  qr-docs.ts              # Machine-readable API documentation
  stats.ts                # Usage counters in Upstash Redis (increment + read)
  cors.ts                 # CORS headers
lib/utils.ts              # Utility functions (cn, maskIban)
lib/seo.ts                # SEO utilities (canonical, hreflang alternates, FAQPage + BreadcrumbList JSON-LD; render with components/json-ld.tsx)
env.ts                    # T3 env validation
messages/{sk,en,cs}.json  # Translation files (namespaced keys)
docs/
  features.json           # Feature catalog (name, source, route, category)
  analytics-events.json   # Analytics event map (event names, properties, sources)
public/openapi.json       # OpenAPI 3.1 spec - keep in sync with qr-schema.ts and route.ts
```

## Key Patterns

- **Server Components by default** - Only add `"use client"` when the component uses hooks, event handlers, or browser APIs. Push client boundaries to the smallest interactive leaves:
  - Page-level layouts, headings, cards, and static text must stay server components
  - Extract interactive parts (buttons with onClick, forms, state) into small client "islands"
  - Pass server-rendered content into client components via `children` prop (RSC composition)
  - `useTranslations` from `next-intl` works in both server and client components — prefer server
  - `getTranslations` from `next-intl/server` for async server components
  - Pure styled wrappers (e.g. table, label) without hooks must not have `"use client"`
  - `next/dynamic` with `ssr: false` requires a `"use client"` wrapper — cannot be used in server components
- **No `dynamic({ ssr: false })` wrappers for hydration** - the old `*-loader.tsx` pattern caused Next 16 hydration races and was retired. `next/dynamic` without `ssr: false` is still used to lazy-load heavy client pieces (`ShareLinkDialog`, `CustomizerSheet` in `qr-preview-card.tsx`). The one remaining `ssr: false` is `features/api/api-card-dynamic.tsx`, a below-the-fold lazy load with a skeleton added for Lighthouse (14539e5), not a hydration workaround.
- **localStorage-driven UI** - Components that read `localStorage` on mount must initialize state to a stable SSR value (e.g. `useState(false)`) and update inside `useEffect`. Avoids `dynamic({ ssr: false })` wrappers (see the bullet above).
- **Feature-based organization** - Domain logic grouped in `features/` directory
- **Zustand store hooks** - Each feature has its own store with granular selectors:
  - Payment: `useDraft()`, `useDraftData()`, `useDraftActions()` (the payment being edited), `usePaymentHistory()`, `usePaymentActions()`
  - Bulk: `useBulkRows()`, `useBulkResults()`, `useBulkActions()`, etc.
  - Customizer: `useCustomizerConfig()`, `useCustomizerActions()`, `useCustomizerTemplates()` (shared by home sheet + /studio page)
- **Form validation** - Zod schema over the draft (`useDraftStatus`); errors show for touched fields only
- **Translated Zod validation** - Use schema factory functions (e.g. `createSchema(messages)`) since hooks can't be called in schemas
- **Base UI Dialog** - Inline wrapper components (DialogPortal, DialogOverlay, DialogContent), not shadcn re-exports
- **`useCopyState` hook** (`lib/hooks/use-copy-state.ts`) - shared copy-to-clipboard icon-swap: returns `{ copied, trigger }` with auto-reset (default 2s). Used in `api-card.tsx`, `share-link-dialog.tsx`, `features/docs/components/copy-button.tsx`. Reuse instead of reimplementing setCopied/setTimeout.

## Design System

- **No border radius** — All UI components use `rounded-none`. Buttons, cards, inputs, dialogs, badges, alerts — everything is sharp-cornered. When creating new UI elements, always use `rounded-none` or omit border-radius entirely. Never use `rounded-md`, `rounded-lg`, etc.
- **Match existing patterns** — Always check existing shadcn/Base UI components before creating custom UI. New interactive elements must visually match the established design (borders, spacing, colors, typography).
- **Tokens (v2 design)** — Geist Sans for text, Geist Mono for IBANs, amounts and symbols. Type scale 12 / 14 / 16 / 20 / 28 px: page `h1` is `text-[28px] leading-9 font-semibold`, section `h2` is `text-xl font-semibold`. Inputs are 40 px high with 16 px text (no iOS zoom). Colors live in `app/globals.css`: `--link` (#003399, SEPA blue) for links, the active nav item and the focus ring; `--input` (#8a8a8a) for field borders; `--border` (#e5e5e5) for dividers; primary buttons are black. Focus is a 2 px `--ring` outline with a 2 px offset from the base layer, so components don't add their own ring. There is no pixel font any more.
- **Phone layout of the generator** — below `lg` the QR panel sits under the form, so `MobileQr` (`features/payment/components/mobile-qr.tsx`) adds a strip at the top (portaled into `#mobile-qr-slot` in the home page) and a fixed bar at the bottom with the next step. Both hide while the panel itself is on screen or the form is scrolled away. Download, copy and share go through `useQrActions` so the panel and the bar share their pending state.
- **Motion system** — `app/globals.css` registers `animate-{qr-reveal,shimmer,shake}` and `ease-{out-quad,out-cubic,in-out-quad,out-strong,in-out-cubic}` via Tailwind v4 `@theme`. Use 150-250ms ease-out for feedback (`ease-out-strong` for what enters, `ease-in-out-cubic` for what moves). Prefer opacity + 1-2px translate over scale/zoom (sharp-corner aesthetic). A global `@media (prefers-reduced-motion: reduce)` zeros all custom animations and their delays — no per-element guard required.
- **Mode switch motion** — the generator's tabs draw the active style as a clipped copy of the row that slides to the chosen tab (`useActiveTabClip` in `features/invoice/components/generator.tsx`); what the new mode brings enters through `data-mode-enter` (2 px rise, 200 ms), only after the user switched (`useSwitched`, baseline taken once the stored draft arrived), never on page load. The phone's fixed bar is portaled to `body`, so an animated panel never fades or holds it.
- **Animation utilities come from `tw-animate-css`** — `animate-in`, `fade-in-0`, `slide-in-from-{top,bottom,left,right}-{n}`, `data-[starting-style]:` etc. Combine with Base UI `data-open` / `data-closed` for enter/exit transitions.

## Code Standards

Hooks (lefthook, installed by `bun install`):

- pre-commit runs `ultracite fix` on the staged files and restages the fixes.
- pre-push runs `bun run check-types` and the unit tests in parallel.
- `bun run verify` runs whole-repo lint, types and tests.
- A failing hook is fixed at its cause. `--no-verify` and `LEFTHOOK=0` ask Roman first.

## Path Alias

`@/*` maps to project root (e.g., `@/components/ui/button`)

## Gotchas

- **Client code validates with `zod/mini`**: the full `zod` ships every error locale (about 65 KB gzipped). `features/payment/schema.ts` is on the homepage, so it uses `zod/mini`; the API and server code use the full one, and the backup schema loads only when a file is saved or read.
- **Dynamic `import()` — don't wrap in try-catch**: Let errors propagate naturally to the caller. Never use `let x; try { x = await import(...) } catch { ... }` — it's ugly, loses the stack trace, and the caller already handles errors. Use bare `const { x } = await import("lib")`.
- **`bunx shadcn` hangs**: CLI often hangs on "Resolving dependencies". Fetch source from `https://ui.shadcn.com/r/styles/base-lyra/<component>.json` instead
- **Biome suppression in JSX props**: Use `// biome-ignore` inline comment on the prop line, not `{/* */}` JSX comment
- **No `client-zip`**: ZIP export uses a zero-dependency manual implementation (STORE method) because Turbopack can't chunk the ESM-only `client-zip` package. Don't re-add it.
- **`ultracite fix` touches unrelated files**: Auto-fix may reformat files you didn't change (trailing newlines, commas). This is normal - include them in the commit.
- **Announcement banner**: Change `ANNOUNCEMENT_ID` in `components/announcement.ts` and update `Announcement.message` in translation files. Old dismissed banners won't block new ones. The banner renders on the server; a dismissed one is hidden before paint by `ANNOUNCEMENT_SCRIPT` in the layout `<head>`, so it never appears after hydration and shifts the page.
- **No analytics on navigation Links**: Don't add `track()` to `onClick` of `<Link>` for route navigation. Track real interactions (form submits, dialog actions, downloads) instead.
- **IndexedDB data arrives after mount**: history, the draft and designs load a few milliseconds after the first render (`hydratePayments`, `hydrateDraft`, `hydrateCustomizer`). Read them through the store hooks, never copy them into component state at mount. Anything that should apply to the restored draft (URL `?format=`, Czech first-visit defaults) waits for `useDraftReady()`.
- **Preferred format and currency**: only the draft actions that carry the user's own choice write them (`rememberChoice` in `draft-store.ts`). A format from the IBAN, a link, an opened payment or an invoice is no preference.
- **Opening a history entry goes through `openFromHistory`**: the draft store's `load` refuses, by its type, a record that may hold an invoice, because it would drop it.
- **The QR is derived, never stored**: `useLiveQr` draws it from the draft and the design. There is no generate button and no `current` payment with an image. Don't cache a data URL in a store; actions call `ensure()` so a click right after typing sends the payment as it is now.
- **History is saved by the draft**: a draft's QR that stays valid for 2 s, or leaves the page (download, export, copy, share, link), goes to history through `saveDraftToHistory`. The draft keeps updating the entry it created (`historyId`); a payment loaded from history starts unlinked, so editing it adds an entry instead of rewriting a pinned one. The 2 s save skips a payment equal to the draft's `savedFingerprint`: one opened from history, already saved, or removed from history by the user (`forgetHistory`), so it neither jumps to the top on reload nor comes back after Clear history.
- **An invoice lives in the draft**: invoice mode is `draft.mode === "invoice"` with `draft.invoice`. Every invoice change goes through `features/invoice/invoice-draft.ts` (`updateInvoice`), which re-derives `draft.data` (the QR payment) with `invoicePayment`; never set payment fields directly in that mode. The QR format follows the customer's country (`formatForPayer`) until "Zmeniť". An invoice goes to history only with its PDF (`issueInvoice(qr, invoice)`, the invoice exactly as printed); its QR alone saves a plain payment, and `settleDraft` saves nothing in invoice mode, so a half-typed invoice never takes a number. History keeps one entry per invoice number: a PDF replaces the entry with its number, and the number field warns first when that entry is for another customer. A draft rewrites its own entry only while both are plain payments, so an undo across the mode switch never turns an invoice into a payment. The suggested number follows the invoice issued last (issue date, then number) and skips every number in history (`suggestInvoiceNumber`); the last issued number is also kept in `meta` (`lastIssuedInvoice`, through the profile store), so Clear history does not restart the series. Invoices and pins don't count toward the 50 kept plain payments.
- **Invoice v1 is for non-VAT-payers only**: `vatBlock` refuses the PDF for a VAT payer (from 1. 1. 2027 an SK payer must send an SK business a Peppol e-invoice) and the panel links to OKfaktura. Don't add VAT calculation here. Printed labels come from `features/invoice/labels.ts` in the supplier's language, not from next-intl, and the PDF file name is ASCII (Chromium saved "download" for a name with "ú").
- **A pin is `PaymentRecord.name`**: pinned entries sort first and are never trimmed. The pin is one toggle (sheet and history page); it stores the recipient name there, so there is no naming step any more. `historyReady` in the payment store says IndexedDB has answered: wait for it before showing an empty history.
- **The service worker never precaches pages**: Serwist's precache route answers before any other route, so a precached page would bypass the locale redirect in `proxy.ts` and keep a visitor online on the old deploy. Pages that must open offline are listed in `OFFLINE_PAGES` in `app/serwist/[path]/route.ts`. The worker URL is the same for every language; at install it fetches the pages of every language its open tabs and its previous page cache used (Slovak by default) into `pages-<build>`, and each page load posts its language so a new one is filled in. A page is cached only when every script and style it names is in this build's precache, so a page from a newer deploy never sits next to old chunks; a redirected `/` is kept as a redirect. Navigations read the network first (4 s) and never write to the cache. The worker registers after `load` in production builds only, so `bun dev` never serves stale chunks; check offline behaviour on `bun run build && bun start`.
- **Other tabs follow history, designs and the supplier**: a store that gives `persistence.ts` a `replace` is reloaded when another tab saves that slice, when the tab is shown again, and when a save finds that another tab deleted what this one still shows (payments and templates are written row by row; a row this page saw that is gone is not written back). `replace` sets the store without saving it back; a change made here while the reload reads is written first and the read repeats. A design set from another tab rebases the undo steps instead of adding one. The last issued invoice number only moves forward. The draft has no `replace`: each tab edits its own, and the one saved last opens next time.
- **A backup merges, it never overwrites**: `mergeBackup` keeps everything here and adds what the file has. A payment already here (same fingerprint) stays; an invoice with the same number and customer keeps the later copy, for another customer both stay. New plain payments fill only the room the 50-entry limit leaves. Templates from a file get new ids (an id from a file must never meet a row here: the current design's row is `"current"`). The backup's design replaces only the default one. Entries are validated one by one, so a bad entry is skipped and counted, not the whole file. A new persisted field belongs in the backup schema too, or a restore drops it.
- **Undo steps**: every draft or design change is a step, merged per field within 1 s. A programmatic change that the user did not make (URL format, standing-order default) goes through `withoutUndo`. Inside text inputs Ctrl+Z is the browser's own.
- **Legacy localStorage keys**: `qrPayments.v1`, `qrCustomizer.v1`, `qrStudio.v1` and `qrBranding.v1` are imported once (flag `localStorageImport` in the `meta` table). After that `qrPayments.v1` is cut down to format and currency on every start, because "Clear history" must leave no copy of IBANs behind; the design keys stay for a rollback. Don't write to any of them.
- **Zustand `onRehydrateStorage` does not auto-persist**: Mutating state inside the callback only updates in-memory state. If you also remove legacy localStorage keys there, a user closing the tab before any setState loses everything. Either keep migration idempotent (don't remove old keys) or trigger a setState after migration.
- **Persisted union fields need `.includes()` validation in migration, not `??=`**: `??=` only fills `undefined`. A stale value from a previous release (`downloadSize: "huge"`) survives and crashes downstream lookups (`DOWNLOAD_SIZE_PX[value]`). Pattern: `if (!ALLOWED_VALUES.includes(config.field)) { config.field = DEFAULT.field; }` - see `migrateConfig` in `features/customizer/store.ts`.
- **Renderer scope**: the home form, the customizer sheet and `/studio` render through `renderCustomizerQR` (`features/customizer/renderer.ts`): gradients, logo, frame. Bulk export uses the client `generatePaymentQR` with basic branding (colors, center text). `/api/v1/qr` uses `generatePaymentQRServer` with colors only. Don't pipe the full customizer config into bulk or the API.
- **Share links carry the payment in the URL fragment** (`/p#d=...`), decoded in the browser by `app/[locale]/p/shared-payment.tsx`. Never move it back to the query: the privacy policy promises the server does not see it. Old `?d=` links are still read, and `components/analytics.tsx` strips that query before a pageview is sent.
- **`useTransition` swallows thrown errors** — async callbacks inside `startTransition(async () => ...)` silently drop rejections. Always wrap the body in `try/catch` with `console.error` + `toast.error`. React does not surface the failure anywhere otherwise.
- **New external host = CSP change**: pages carry a Content-Security-Policy (`next.config.ts`) that lets scripts, requests and images reach only this site. A new script, API, font or image host has to be added there, or the browser blocks it. The policy exists so injected code cannot send IBANs elsewhere: add the exact host, never `https:`.
- **A failed save is retried, never read over**: while the last save of a slice failed (`slice-sync.ts`), showing the tab saves it again instead of reading storage, so an unsaved invoice is not replaced by the older copy.
- **Data URL downloads — use `<a href={dataUrl}>` directly**. Don't `fetch(dataUrl)` → `blob` → `createObjectURL`; data URLs are already in-memory and the round-trip adds latency with zero benefit. Pattern: `link.href = dataUrl; link.download = name; link.click()`.
- **Clipboard / Web Share from a canvas — use `canvas.toBlob()` directly**. Don't go via `canvas.toDataURL` then `fetch(dataUrl).blob()`; that's a full PNG encode + decode + re-encode for nothing. `features/payment/resize-qr.ts` exposes `resizePngToBlob` for this; mirror the split if you add another export path.

## Optional Payment Fields

Users opt into extra fields per format through the Fields menu in the payment form. Adding one requires keeping these in sync:

- `features/payment/optional-fields.ts` - field config and the list of formats that support it
- `features/payment/field-rules.ts` - length limit and, for a field some formats lack, `FIELD_FORMATS`
- `features/payment/schema.ts` - form validation
- `features/payment/qr-payload.ts` and the format's encoder - the field must reach the QR payload
- `features/payment/share-link.ts` - a compact key, encoded and decoded
- `features/payment/store.ts` - `fingerprintExtras`, otherwise history merges payments that differ only in this field
- `features/payment/draft.ts` - `EMPTY_PAYMENT`, and `SUGGESTION_FIELDS` if picking an IBAN suggestion should copy it
- `features/backup/backup.ts` - `paymentFields`, the backup file's validation (it does not compile without the field)
- `messages/{sk,en,cs}.json` - `PaymentForm.<labelKey>`

Then follow "API Changes" below.

## Locale Routing

`proxy.ts` picks the locale by country before browser language. Visitors from SK get `sk` and visitors from CZ get `cs`, read from the `x-vercel-ip-country` header. Everyone else falls back to next-intl's `Accept-Language` detection. A locale prefix in the URL or a `NEXT_LOCALE` cookie always wins.

Routes are listed in `pathnames` in `i18n/routing.ts`, so `Link` hrefs are typed. A new page needs an entry there, and may give each locale its own slug (the SEO landing pages and the QR reader do). `localePath` in `lib/seo.ts` resolves the localized slug for canonical and hreflang URLs.

Pages are prerendered per locale. `app/[locale]/layout.tsx` is the root layout and `i18n/request.ts` reads the locale from `next/root-params`, so there is no `setRequestLocale`. Don't add an `app/layout.tsx` above it and don't call `headers()` or `cookies()` in shared layouts: either one turns every page dynamic. Route handlers and server actions can't read root params, so pass the locale explicitly there (`getTranslations({ locale })`).

## Customizer Guardrails

Guardrails surface scannability risks live in the customizer (`features/customizer/guardrails.ts`). Adding one requires keeping these in sync:

- `features/customizer/guardrails.ts` - add the key to the `GuardrailKey` union and a check in `checkGuardrails`
- `messages/{sk,en,cs}.json` - translate `Branding.guardrail.<name>`

Severity `"warning"` shows a "may be hard to scan" link under the home QR (via `useGuardrails`); the design still applies live, and Done only closes the sheet. `"info"` is non-blocking guidance. Don't surface raw technical metrics (contrast ratios, thresholds) in the message text - keep copy actionable.

## API Changes

When modifying the `/api/v1/qr` endpoint, keep these files in sync:

- `app/api/v1/qr/route.ts` - route handler (error responses, headers)
- `lib/api/qr-schema.ts` - TypeScript types and Zod validation
- `lib/api/qr-docs.ts` - machine-readable docs (returned by GET)
- `public/openapi.json` - OpenAPI spec (served at `/api/openapi.json`)
- `features/api/api-card.tsx` - homepage API card (rate limit display is hardcoded)

When changing formats, rate limits, or parameters, also update:

- `packages/mcp-server/src/tools.ts` - MCP server tool schemas, FORMATS_INFO, getSuggestion
- `features/webmcp/register-webmcp-qr.ts` - browser WebMCP tool schema + format validation
- `public/llms.txt` and `public/llms-full.txt` - LLM-optimized documentation
- `docs/chatgpt-gpt/gpt-config.md` - ChatGPT Custom GPT system prompt
- `features/docs/data/parameters.ts` - docs page parameter table
- `features/docs/components/try-it-form.tsx` - docs try-it form format options
- `features/faq/data.ts` - FAQ answers (all 3 locales: sk, en, cs)
- `app/[locale]/json-ld.tsx` - JSON-LD structured data (rate limits)

## Documentation JSONs

`docs/features.json` and `docs/analytics-events.json` are the source of truth for features and tracked events.

- **Before implementation**: Read the relevant JSON to understand existing features/events
- **After changes**: Update the JSON if you added, removed, or modified a feature or analytics event
- Keep `source` paths accurate — they must point to real files

## Worktrees

Use `.worktrees/` directory for git worktrees (project-local, hidden).
