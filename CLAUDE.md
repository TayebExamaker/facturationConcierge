# Concierge One Invoicing — Project Context for Claude Code

PWA de facturation pour **CONCIERGE ONE GROUP LTD** (concierge de luxe).
Stack 100 % installable (Windows / Mac / iOS via Safari).

## Stack

- **Next.js 14** (App Router) + TypeScript strict
- **Supabase** (Postgres + Storage) — schéma dans `supabase/migrations/`
- **Tailwind CSS** + **shadcn/ui** (style new-york)
- **Poppins** via `next/font/google` (font-sans + font-serif)
- **@ducanh2912/next-pwa** (Workbox) — service worker auto-généré
- **@react-pdf/renderer** pour la génération PDF côté client (lazy-loaded au clic, pas en SSR)
- **unpdf** (build pdf.js serverless, sans web worker) pour le parsing PDF côté serveur (server actions) — remplace `pdfjs-dist`, qui cassait sur Vercel à cause de la résolution du worker
- **papaparse** pour l'export CSV
- **react-hook-form** + **zod** pour les formulaires

## Design system

Light theme, sobre, accents noirs — refonte "app native" (motion partout, mobile-first).

- **Canvas** : off-white `#F7F8FA` (`--background`), surfaces blanches (`--card`)
- **Foreground / Accent** : slate-900 (`#0F172A`)
- **Rayons** : `--radius` 0.875rem ; cartes `rounded-2xl`, hero `rounded-3xl`
- **Typo** : Poppins partout (sans + serif aliasés) ; titres de page via `<PageHeader>` (large title iOS)
- **Card** : `.luxury-card` (blanc, bordure hairline, ombre douce) ; `.ink-card` (hero noir, ex. KPI "Outstanding") ; `.eyebrow` (micro-label uppercase)
- **Variant bouton noir** : `<Button variant="gold">` (héritage du token, rendu en `bg-foreground text-background`) ; tous les boutons ont un `active:scale` de feedback
- **Statuts** : teintes douces sémantiques (`STATUS_TONE` dans `components/invoice/status-pill.tsx`) — draft slate, sent sky, paid emerald, overdue rose
- **Bandeaux noirs** : header de tableau ligne items (preview/PDF) utilise `bg-navy-900 text-white`

### Shell & motion

- **`motion`** (`motion/react`, ex framer-motion) pour toutes les animations. `MotionConfig reducedMotion="user"` dans `AppChrome`.
- **`components/layout/app-chrome.tsx`** : shell persistant monté dans `app/layout.tsx` — sidebar desktop (lg+), top bar + **tab bar flottante** mobile (< lg). `/login` et `/offline` sont rendus sans chrome.
- **`useImmersive()`** : masque la tab bar tant que le composant est monté (utilisé par `InvoiceForm`, qui a sa propre barre d'action fixe).
- **`components/layout/page-shell.tsx`** : conteneur + transition d'entrée de page (rejouée à chaque navigation via `app/template.tsx`). **`page-header.tsx`** : `PageHeader` (eyebrow / title / badge / actions / back) + `LoadError`.
- **`components/motion/`** : `primitives.tsx` (springs `SPRING_*`, `FadeIn`, `Stagger`/`StaggerItem`, `Avatar` initiales), `number-ticker.tsx` (compteur animé, 21st.dev).
- **`components/ui/bottom-sheet.tsx`** : sheet glissable (21st.dev BeUI) + `SheetAction` — à utiliser sur mobile à la place des dropdowns/popovers. `Dialog` s'affiche lui-même en bottom sheet sur mobile.
- Safe areas : `viewportFit: "cover"` + utilitaires `.pt-safe`, `.pb-safe`, `.pb-tabbar`, `.pb-actionbar` (variables `--safe-*`, `--tabbar-height`, `--sidebar-width`).

## Conventions & ownership

| Domaine | Dossiers / fichiers |
|---|---|
| **FRONT** (UI) | `app/(routes)/`, `components/ui/`, `components/dashboard/`, `components/invoice/`, `components/import/`, `components/layout/`, `components/brand/`, `components/motion/` |
| **BACK** (DB + actions + PDF/CSV) | `supabase/migrations/`, `lib/supabase/`, `app/actions/`, `lib/pdf/`, `lib/csv/`, `lib/currencies.ts` |
| **INFRA** (PWA) | `public/manifest.json`, `public/icons/`, `scripts/generate-icons.mjs`, `components/pwa/`, `app/offline/`, `app/template.tsx`, `app/install-prompt-mount.tsx` |
| **QA** (validation, errors, helpers) | `lib/validation/`, `lib/format.ts`, `lib/dedupe.ts`, `lib/errors.ts`, `lib/responsive.ts`, `hooks/`, `components/error-boundary.tsx`, `components/import/manual-entry-fallback.tsx` |
| **Shared (locked)** | `app/layout.tsx`, `app/globals.css`, `tailwind.config.ts`, `next.config.mjs`, `package.json`, `tsconfig.json`, `lib/utils.ts`, `lib/company.ts` |

## Contrats d'API clés

- `app/actions/invoices.ts` exporte : `listInvoices`, `getInvoice`, `createInvoice`, `updateInvoice`, `deleteInvoice`, `setInvoiceStatus`, `getNextInvoiceNumber`, `checkInvoiceNumberExists`, `importInvoiceFromPdf`, `parseInvoicePdfOnly`, `exportInvoicesCsv`.
- **Credit notes** : lignes de `public.invoices` avec `document_type = 'credit_note'` (+ `credited_invoice_id` / `credited_invoice_number`, migration `0006`). Même séquence de numéros que les factures. Montants stockés **positifs** ; toute agrégation passe par `signedTotal()` (`lib/credit-note.ts`). Statut `paid` = remboursé (affiché "Refunded"). `payment_instructions` d'un credit note = détails du remboursement, **jamais** le bloc bancaire global. Actions : `createCreditNote(invoiceId, { amount?, refundDetails?, date?, notes? })`, `listCreditNotesFor(invoiceId)`.
- `lib/pdf/generate.tsx` exporte : `InvoicePdfDocument`, `renderInvoicePdfBlob(invoice)`, `invoicePdfFilename(invoice)`. **Toujours importer en lazy** depuis un client component (`await import("@/lib/pdf/generate")` à l'intérieur d'un handler) — l'import statique casse le SSR.
- `lib/format.ts` : `formatMoney(amount, currency)`, `formatDate(date)`, `formatInvoiceLabel(num, name)`, `pascalCaseName`, `parseMoneyInput`.
- Filtres invoice (côté server) : `{ status?, currency?, clientName?, dateFrom?, dateTo? }`. **Ne pas confondre avec** `client / from / to` (état local de la FilterBar).
- Champ date sur l'invoice : **`date`** (pas `issue_date`). Adresse client : **`client_address`** (pas `delivery_address`).
- `app/actions/settings.ts` exporte : `getPaymentInstructions`, `isPaymentInstructionsCustomized`, `updatePaymentInstructions(text, applyToExisting?)`, `resetPaymentInstructions`.
- **Coordonnées bancaires** : la source de vérité est la table `public.app_settings` (une ligne par `company`), éditable depuis `/settings`. `PAYMENT_BLOCK` (constante `lib/company.ts`) n'est plus qu'un **fallback / reset usine**. `invoices.payment_instructions` est un **override par facture** : `null` = suit le bloc global (résolu à la lecture dans `listInvoices` / `getInvoice`). Ne jamais inliner le bloc dans un composant.
- **API CRM (lecture seule)** : `app/api/v1/*` (summary, unpaid, invoices, invoices/[ref], clients, clients/[key]), helpers dans `lib/api/core.ts`. Auth par clé `CRM_API_KEY` (Bearer ou `X-API-Key`) — `/api/v1` est exclu du middleware cookie, donc **chaque route doit passer par `handler()`/`guard()`**. Impayé = statut ≠ `paid` (aligné sur le dashboard). Doc : `docs/API-CRM.md`.
- **Serveur MCP (Claude)** : `lib/mcp/server.ts` (outils + JSON-RPC), `lib/mcp/http.ts`, routes `app/api/mcp` (clé en header) et `app/api/mcp/[key]` (clé dans l'URL, pour claude.ai). Streamable HTTP **stateless JSON** (pas de session/SSE). Deux niveaux d'accès selon la clé (`mcpScope()` dans `lib/api/core.ts`) : `CRM_API_KEY` = lecture + `record_payment` / `record_payments` (lot) / `set_invoice_status` ; `MCP_WRITE_KEY` (clé distincte, ≥32 car., refusée par `/api/v1`) = idem + `create_invoice` / `update_invoice` / `create_credit_note` (outils marqués `scope: "full"`). **Jamais via MCP** : suppression, coordonnées bancaires (`app_settings`, `payment_instructions` d'une facture), numéro ou totaux fournis par l'appelant — les schémas zod sont `.strict()`, garder cette règle pour tout nouvel outil.

## Pièges connus

- **`new Date()` au scope module** dans un client component → hydration mismatch sous HMR (server et client évaluent à des moments différents). Toujours déférer à un `useEffect` post-mount.
- **`@react-pdf/renderer` importé statiquement** depuis un `'use client'` → casse le SSR avec "Element type is invalid". Lazy load uniquement.
- **`<html suppressHydrationWarning>`** est intentionnel : protège contre les extensions navigateur (Dark Reader, Grammarly…) qui injectent des attributs avant l'hydratation.
- **Status enum** = `draft | sent | paid | overdue` uniquement. Pas de `void`.
- Le bouton `variant="gold"` est nommé pour des raisons historiques mais rend en **noir** (héritage du token `gold` repurposé).

## Commandes utiles

```powershell
npm run dev          # dev server (auto-fallback de port si 3000 occupé)
npm run build        # build prod + génération du service worker
npm run start        # lance le build prod
npm run typecheck    # tsc --noEmit
npm run lint
node scripts/generate-icons.mjs   # régénère les icônes PNG/SVG à partir du master
```

## Variables d'environnement

`.env.local` (jamais commité) :

```
NEXT_PUBLIC_SUPABASE_URL=https://YOUR-PROJECT.supabase.co   # base URL, PAS /rest/v1/
NEXT_PUBLIC_SUPABASE_ANON_KEY=sb_publishable_...
```

## Skills disponibles

Trois skills sont installés et utilisables pendant les sessions sur ce projet :

### `ui-ux-pro-max` (installé localement)

UI/UX design intelligence : 50+ styles, 161 palettes, 57 pairings typographiques, 99 règles UX, etc.
**Quand l'invoquer** : refonte visuelle, choix de palette/typo, audit a11y/responsive, restructuration de composants.
**Localisation** : `C:\Users\trunk\.claude\skills\ui-ux-pro-max\SKILL.md`

### `frontend-design` (plugin)

Création d'interfaces frontend distinctives, production-grade, évitant l'esthétique générique "AI".
**Quand l'invoquer** : nouvelle page, composant signature, hero/landing custom, polish design.

### `code-reviewer` (development/code-reviewer)

Revue de code (best practices, sécurité, perf, lisibilité).
**Quand l'invoquer** : après un gros refactor, avant un commit important, audit d'un fichier.
Installé via `npx claude-code-templates@latest --skill development/code-reviewer`.
**Localisation** : `./.claude/skills/code-reviewer/` (skill projet, contrairement à `ui-ux-pro-max` qui est global).

## Comment travailler avec Claude Code sur ce projet

- Pour un changement visuel non-trivial → demander d'invoquer `ui-ux-pro-max` ou `frontend-design`.
- Pour une revue → invoquer `code-reviewer`.
- Pour les pages : `app/page.tsx` redirige sur `/dashboard`. Le formulaire vit à `/invoices/new`, l'édition à `/invoices/[id]?edit=1`, l'import à `/invoices/import`, les coordonnées bancaires globales à `/settings`.
- Le mode dev Next.js désactive le PWA (`disable: process.env.NODE_ENV === "development"` dans `next.config.mjs`) — pour tester l'installation PWA il faut `npm run build && npm run start`.
- Quand un agent BACK et FRONT travaillent en parallèle, **les contrats d'API ci-dessus sont la source de vérité**. Si un agent dévie, c'est l'agent FRONT qui s'aligne sur les noms du schéma.
