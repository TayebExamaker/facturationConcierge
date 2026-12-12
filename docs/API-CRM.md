# API CRM — Concierge One Invoicing (v1, lecture seule)

Base URL : `https://<ton-domaine>/api/v1`
Auth : header `Authorization: Bearer <CRM_API_KEY>` (ou `X-API-Key: <CRM_API_KEY>`).
La clé se définit dans la variable d'env `CRM_API_KEY` (≥ 24 caractères ; plusieurs clés séparées par des virgules pour faire une rotation).

Toutes les réponses sont en JSON. Les montants ne sont **jamais additionnés entre devises**. Les credit notes comptent en négatif.
"Impayé" = tout document dont le statut n'est pas `paid` et dont le solde (`amount_due`) n'est pas à 0, net de ce qui a déjà été encaissé (`amount_paid`).

| Endpoint | Contenu |
|---|---|
| `GET /api/v1` | Liste des endpoints (pas besoin de clé) |
| `GET /api/v1/summary` | Totaux par devise : facturé, payé, impayé, en retard + compteurs |
| `GET /api/v1/unpaid` | Toutes les factures impayées, plus anciennes d'abord, avec totaux par devise |
| `GET /api/v1/invoices` | Liste paginée, filtrable |
| `GET /api/v1/invoices/{numéro ou uuid}` | Une facture (ex. `/invoices/3398`) |
| `GET /api/v1/clients?q=...` | Annuaire clients + totaux par devise |
| `GET /api/v1/clients/{nom}` | Un client + toutes ses factures (ex. `/clients/onyx%20carriage`) |

Filtres de `/invoices` : `status` (`draft,sent,paid,overdue`, séparés par virgule), `unpaid=true`, `currency=EUR`, `client=<texte>`, `from=YYYY-MM-DD`, `to=YYYY-MM-DD`, `type=invoice|credit_note`, `limit` (1–500, défaut 100), `offset`.

Champs utiles d'une facture : `number`, `label`, `status`, `client.name`, `date`, `days_since_issue`, `currency`, `items[]` (description / quantity / unit_price / amount), `total`, `amount_paid`, `amount_due`, `pdf_url`. Les coordonnées bancaires ne sont pas exposées.

Exemple :

```bash
curl -H "Authorization: Bearer $CRM_API_KEY" "https://<ton-domaine>/api/v1/invoices?client=schwartz&unpaid=true"
```

Erreurs : `{ "error": { "code": "...", "message": "..." } }` — 401 clé invalide, 400 paramètre invalide, 404 introuvable, 503 API non configurée.

---

# Serveur MCP (Claude)

Permet à Claude (claude.ai, app desktop/mobile, Claude Code) ou à une autre app compatible MCP de lire les factures, d'enregistrer les paiements et — avec la clé d'écriture — de créer et modifier des factures.

## Deux clés, deux niveaux d'accès

| Variable (Vercel) | Accès sur `/api/mcp` | Accès sur `/api/v1` |
|---|---|---|
| `CRM_API_KEY` (≥ 24 car.) | Lecture + paiements + statut | Lecture |
| `MCP_WRITE_KEY` (≥ 32 car.) | Tout ce qui précède **+ création / modification de factures, credit notes** | Refusée |

- Générer une clé : `node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"`
- Les deux clés doivent être **différentes** (une valeur présente dans les deux variables n'obtient que l'accès standard).
- Rotation sans coupure : mettre `ancienne,nouvelle`, mettre à jour les apps, puis retirer l'ancienne. Redéployer après tout changement de variable.
- Tant que `MCP_WRITE_KEY` est vide, aucune création / modification n'est possible via MCP, et les outils correspondants n'apparaissent même pas.

## Connexion

- **claude.ai / app Claude** : Réglages → Connecteurs → *Ajouter un connecteur personnalisé* → URL :
  `https://facturation-concierge.vercel.app/api/mcp/<CLÉ>`
  (la clé est dans l'URL car ce formulaire n'accepte pas de header — ne partage jamais cette URL, elle vaut mot de passe).
- **Claude Code** :
  `claude mcp add --transport http concierge https://facturation-concierge.vercel.app/api/mcp --header "Authorization: Bearer <CLÉ>"`
- **Autre app** : `POST https://facturation-concierge.vercel.app/api/mcp` avec `Authorization: Bearer <CLÉ>` (ou `X-API-Key`). Préférer le header à l'URL dès que l'app le permet : une URL finit dans les journaux d'accès.

`<CLÉ>` = `CRM_API_KEY` pour un accès lecture + paiements, `MCP_WRITE_KEY` pour pouvoir aussi créer / modifier.

Outils exposés :

| Outil | Rôle |
|---|---|
| `get_summary` | Totaux par devise (facturé / payé / impayé) |
| `list_unpaid` | Impayés, filtrables par client, devise, ancienneté |
| `search_invoices` | Recherche (client, statut, dates, texte dans les lignes…) |
| `get_invoice` | Une facture complète |
| `list_clients` / `get_client` | Annuaire clients et fiche client |
| `find_invoices_for_payment` | Rapprochement : à partir d'un virement (montant, devise, payeur), propose les factures correspondantes, y compris les combinaisons de 2–3 factures |
| `record_payment` ✏️ | Enregistre un paiement : solde complet → statut `paid` ; partiel → déduit ("Amount paid") |
| `record_payments` ✏️ | Même chose par lot (100 max) — pour un rapprochement complet |
| `set_invoice_status` ✏️ | Change le statut |
| `create_invoice` ✏️🔑 | Crée une facture. Numéro attribué par le serveur, totaux recalculés depuis les lignes, `amount_paid` pour un acompte |
| `update_invoice` ✏️🔑 | Modifie une facture : seuls les champs envoyés changent. `items` remplace toutes les lignes, `add_items` en ajoute |
| `create_credit_note` ✏️🔑 | Credit note sur une facture (totale, ou partielle avec `amount`) |

✏️ = écrit dans la base. 🔑 = nécessite `MCP_WRITE_KEY`.

## Garde-fous

- **Jamais accessible par MCP, quelle que soit la clé** : la suppression d'un document, les coordonnées bancaires (bloc global de `/settings` et `payment_instructions` d'une facture — une facture créée par MCP suit toujours le bloc global), les factures de l'autre société qui partage la table.
- Les coordonnées bancaires ne sont jamais renvoyées dans les réponses.
- Arguments validés strictement : tout champ inconnu est refusé (pas ignoré), longueurs et montants bornés, 100 lignes max, dates et devises vérifiées.
- Le numéro de facture et les totaux ne sont jamais fournis par l'appelant.
- Une facture `paid` ou une credit note a ses montants et sa devise verrouillés.
- `update_invoice` n'écrit que si la facture n'a pas changé depuis sa lecture (pas d'écrasement d'une modification faite en parallèle dans l'app).
- Requête limitée à 512 Ko, lot JSON-RPC limité à 20 messages traités un par un.
- Chaque écriture laisse une ligne `[mcp] write` dans les logs serveur (outil, niveau d'accès, numéro, heure — ni données client ni clé).
