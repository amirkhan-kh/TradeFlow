# Architecture

Smallest correct cut. One truth per fact. Same domain name on API, DB, and UI folder.

## Shape

```
browser ── Next.js (frontend/, :3001) ── /api/v1/* rewrite ──> Express (backend/, :4000) ── pg ──> PostgreSQL
            app/ (thin routes)                                   app.ts → modules/<domain>/router
            features/<domain>/ (screens)                         router → service → repository → db
            shared/ui, shared/lib                                core/ (auth, db, http, config, seed)
```

Auth: JWT in `tf_token` httpOnly cookie (or `Bearer`). `frontend/src/proxy.ts` redirects `/dashboard/*` → `/login?next=…` without cookie. Backend `requireAuth` on everything except `/auth/*` and `/public/leads`. Role gate: `allow(...roles)`; `admin` passes all. `requireAuth` loads `role`, `active`, `token_version` from `users` on every request (JWT carries `v`); bumping `token_version` (role change, password reset/change, block, "sessiyalarni yopish") ends all sessions of that user. Login: 5 failures per username+IP → 15 min lock (429, in-memory, single API process).

## Module map (backend `modules/` ↔ frontend `features/` ↔ route)

| Domain | Backend | UI route | Writes |
|---|---|---|---|
| auth | `auth` | `/login` | session cookie |
| dashboard | `dashboard` | `/dashboard` | — |
| insights | `insights` (service) | `/dashboard/insights` | — (read-only analysis, 5 agents); writes only via `POST /insights/actions`: `create_audit`, `assign_courier` (open delivery, not on an active trip), `draft_trip` (`trips.create`, stays draft), `plan_visit` (one planned visit for the client's agent today; a second click returns the same visit), `record_payment` (collects at most the locked balance, one note per client per day, a second click returns that payment), `transfer_stock` (moves free stock into a low warehouse; the same product and destination on the same day returns the first movement), `restock_failed` (a failed sale delivery whose order is still `shipped`; calls the existing `returned` path, so a second click does not move stock or debt again). Chat may propose logistics assign/draft and `plan_visit`; the UI confirms them. `preview_trip_route` only reads the existing optimize preview. Chat does not propose payments, transfers, restock, or a route write |
| agent-chat | `agent-chat` (service, tools/) | Insights chat panels | — Q&A only (`POST /agents/chat`); LLM tools SELECT-only; default free Gemini Flash (cloud, no local RAM) |
| warehouses | `warehouses` | `/dashboard/warehouses` | CRUD |
| products | `products` | `/dashboard/products` | CRUD. `unit` must be an active row in `units`, except a product that already has that name can keep it after the unit is deactivated. `units.factor` is a whole number of base pieces (`dona` is locked at 1). 1C and iiko insert a missing unit name instead of failing the import |
| stock | `stock` (service) | `/dashboard/stock`, `/dashboard/reports` | in / out / transfer movements; optional lots (FEFO on out); as-of replay of movements. Read-only reports: material movement for a date range and stock value (`quantity * cost`). CSV via `?format=csv`. Dataset ids `stock_material` and `stock_value` are reserved for the 6.5d pivot |
| warehouse-docs | `warehouse-docs` (service) | `/dashboard/warehouse-docs` | draft receipt / write-off / adjustment / supplier return; confirm writes `stock_movements` (`in` / `out` / signed `adjust`, key `whdoc:{docId}:{productId}`). Supplier return is an `out`. A receipt with a supplier posts AP; a supplier return reverses it |
| suppliers | `suppliers` (service) | `/dashboard/suppliers`, finance tab | CRUD plus `balance`. `POST /suppliers/:id/payments` lowers the balance. Detail shows the ledger |
| expenses | `expenses` | `/dashboard/reports` (Foyda) | `spent_on`, category `rent\|salary\|transport\|other`, amount, note. Rough P&L and cash list on `GET /expenses/pnl` |
| reports | `reports` | `/dashboard/reports/debts`, `/sales`, `/rfm`, `/builder` | Debts by territory. Sales by territory (AKB / OKB), category and channel. RFM reads shipped sales only: recency from the window end, frequency, monetary, fixed scores, five segments. A shelf return is not a purchase. No stock write and no balance write. Pivot builder for orders, stock movements, payments and visits. Pivot export is CSV or one-sheet `.xlsx` (`?format=xlsx`, no spreadsheet library). Debts, sales and RFM stay CSV |
| clients | `clients` | `/dashboard/clients`, `/[id]` | CRUD, balance, optional `price_list_id` |
| orders | `orders` (service) | `/dashboard/orders`, `/[id]` | create (`sale` / `shelf_return` / `exchange`). The line price is the client's price list when that product has a row, otherwise `products.price`, and it is stored per base piece. An optional `unit_name` defaults to the product unit. `quantity` is the base integer (`entered × factor`). `entered_qty` keeps what was typed, so a later factor change does not rewrite the line. Stock, reserve and ship use that base integer. A sale takes one active bonus per sold product (highest `min_qty`, compared with the typed quantity). A gift is a `bonus` line at price 0: confirm reserves its base quantity, ship takes it out. A discount percent is stored as `bonus_discount_pct` and added to the order discount; the total stays ≥ 0. A shelf return and an exchange earn no bonus. Shelf return ships stock in and credits the client. Exchange reserves the replacement, then ships both sides. Admin CSV status import previews, then commits in one transaction. Optional `partner_id` is a label only: confirm, ship and payment ignore it. Optional unique `client_request_id` makes a phone POST idempotent (replay 200, no second row). `GET /field/catalog` returns clients, products, prices, bonuses, units, free stock and server time for the signed-in agent or manager. `from_phone=1` lists phone orders; an agent sees only their own |
| price-lists | `price-lists` | `/dashboard/settings/prices` (admin) | Named lists and per-product prices. A missing row uses the product price. Deactivating a list does not change a client who already has it. Deleting the list clears `clients.price_list_id` |
| bonuses | `bonuses` | `/dashboard/settings/bonuses` | A rule: buy `min_qty` of a product, then a gift quantity or a discount up to 50%. `GET /bonuses/match` lists active rules the quantity reaches, highest `min_qty` first. A sale order applies the first of those rules. The catalog itself does not move stock or debt |
| partners | `partners` | `/dashboard/settings/partners` | Partner companies: name, legal name, INN, phone, address. Not a supplier and not a client. No balance and no stock. An order may store `partner_id`. Confirm, ship and payment ignore it. A repeated name or INN is 409 |
| deliveries | `deliveries` | `/dashboard/deliveries` | courier, status |
| payments | `payments` | `/dashboard/finance` | payment → balance down |
| audits | `audits` (service) | `/dashboard/audits`, `/[id]` | counts, complete, approve |
| agents | `agents` | `/dashboard/agents` | — (KPIs). A manager sees only agents in `manager_agents`. The revenue card uses the active agent `revenue` KPI: `manual` reads that plan, otherwise `users.monthly_plan` |
| team | `team` | `/dashboard/staff/kpi` (admin) | Role KPI definitions and one supervisor per agent. Assigning an agent moves them. An empty list clears only that manager |
| team-tasks | `team_tasks` | `/dashboard/staff?tab=tasks` | A task for an active agent, courier or manager. Optional client and due date. Status `open` → `done` or `cancelled`; `done` → `open` or `cancelled`; `cancelled` → `open`. The assignee may open or finish only their own task. Manager/admin assign and cancel. No stock, payment or balance |
| employee-balances | `employee_ledger` | `/dashboard/staff?tab=balance` | Cash an active agent, courier or manager holds. `in` raises the balance, `out` lowers it and cannot pass zero. Append-only. The holder sees only their own rows. Not client debt, not a payment, not stock, not an expense |
| agent-allocations | `agent_stock`, `agent_allocations` | `/dashboard/staff?tab=allocation` | Goods an active agent holds. `give` is a warehouse `out` into the bag. `takeback` is an unlotted warehouse `in`. Free stock and the bag cannot go negative. Reserved stock stays. Another agent gets 404. Not an order and not client debt |
| leads | `leads` | `/` demo form → `/dashboard/leads` | public create, status |
| users | `users` | (no UI yet — task 2.4) | CRUD |
| integrations | `integrations` (service, worker, providers/) | `/dashboard/integrations` (admin) | connections, outbox jobs, calls, 1C product/stock import, outlet Telegram link codes |

`service.ts` exists only where a rule spans tables. Pure CRUD = router + repository.

## Invariants (never break; tests must cover)

1. **Stock**: `quantity >= 0`, `0 <= reserved <= quantity` (DB CHECK). Every change writes `stock_movements`. `idempotency_key` makes a retried move a no-op. Lots are optional: `sum(lots.qty) <= stock.quantity` for the same warehouse and product. An out, shipment, transfer or negative adjustment consumes lots FEFO (earliest `expires_at`, undated last) when any lot has qty. The remainder is unlotted. A receipt names at most one lot. Restock from a returned order comes back unlotted. As-of stock replays movements through that UTC date and does not read `stock`.
2. **Order state machine**: `new → confirmed | cancelled`, `confirmed → shipped | cancelled`, `shipped → delivered | returned`. Terminal: `delivered`, `cancelled`, `returned`.
   - `orders.type` is `sale` (default), `shelf_return`, or `exchange`. A return or exchange requires an active `return_reason_id`. Sale lines are `sale`; a shelf return is only `return` lines; an exchange needs at least one `return` and one `replace` line. Exchange `total` = discounted replace sum − return sum. A shelf return stores `subtotal` and `total` negative, so `SUM(total)` on shipped and delivered orders is the client debt for every type. Credit limit applies to a sale, and to an exchange only when `total > 0`.
   - `confirmed` reserves `sale` and `replace` lines only. A shelf return confirms with no stock change. `cancelled` from `confirmed` releases that reserve.
   - `shipped` of a sale or exchange consumes the reserve, writes `out`, adds `total` to the client balance, and creates a delivery. A shelf return writes one unlotted `in` per product (`return:{orderId}:{productId}`), adds its negative `total` to the balance, and creates no delivery. An exchange also writes those `in` movements for its `return` lines. `delivered` marks the delivery when one exists. `returned` stays the failed-delivery restock and is rejected for a shelf return or an exchange.
   - `returned` (only from `shipped`, via delivery fail with `restock=true`): `in` movement per product (`idempotency_key = restock:{orderId}:{productId}`), quantity back, `changeBalance(-total)` once, delivery `failed`. No payment row — money already collected stays as credit. A second call sees `returned` and does nothing. A repeat of any other status is 409 (`Holat allaqachon shunday`) and writes nothing. Fail without `restock` leaves the order `shipped` (debt and stock stay out).
   - Admin `POST /orders/import` takes `{ csv, commit }`. `commit: false` previews each `number,status` row on this machine and writes nothing. Two legal steps for one number (confirmed, then shipped) are both ok. The same status is a row error. A skipped state is not filled in. `commit: true` writes only when every row is legal, inside one transaction; a stock conflict rolls the file back.
3. **Credit limit**: create order rejected (409) if `credit_limit > 0` and `balance + total > credit_limit`.
4. **Payment**: `amount > 0`, lowers client balance, same transaction. An expense (`amount > 0`, manager) is not a client or supplier balance. `GET /expenses/pnl?from&to` is a rough P&L: sales are `SUM(total)` of orders that were shipped in the UTC period (`shipped` or `delivered`; the period is the ship movement, not delivery), cost is current `products.cost × qty` with return lines negative, profit = sales − cost − expenses in the period. Cash in is client payments. Cash out is expenses plus supplier payments. A restock movement does not count as a sale. A supplier payment (`cash` / `card` / `transfer`, manager) lowers `suppliers.balance` in the same transaction. Confirming a receipt that names a supplier adds `ROUND(Σ qty × products.cost, 2)` and stores it on `warehouse_docs.ap_amount`. A supplier return subtracts the same figure. A document with no supplier posts nothing. The amount is frozen at confirm. A second confirm is 409 and does not post again. Balance may go negative when a payment exceeds the debt.
5. **Audit**: `in_progress → completed` (all items counted) `→ approved` (stock set to counted, `adjust` movements). Completed audit is immutable.
6. **Money**: `NUMERIC(14,2)`, round to 2 decimals in service, never float-compare in SQL.
7. Multi-row writes run in `tx()` with `SELECT … FOR UPDATE` on the row that guards the rule.
8. **Integrations outbox**: domain writes call `emit(db, event, build)` inside their transaction → one `integration_jobs` row per subscribed active integration. Worker (`integrations/worker.ts`, 5s tick, `SKIP LOCKED` lease) delivers with backoff 30s→1h, max 8 attempts → `failed` (manual retry). Never call a remote API inside a domain transaction.
9. **Integration secrets**: `password`-type config fields are AES-256-GCM encrypted (`SECRET_KEY`, fallback `JWT_SECRET`) and returned as `********`; empty/masked value on update keeps the old secret. Inbound URLs authenticate by the 48-hex `token` (rotatable); inactive → 404.
10. **Staff management**: at least one active admin always remains (active admins locked `ORDER BY id FOR UPDATE` before the target row); an admin cannot block self or change own role. Every login, failed login/lock, profile, password and staff change writes `activity_log` in the same transaction.
11. **References**: an assigned agent / courier / auditor must be an active user in that role (`assertAssignee`, 422; an unchanged assignee on edit is kept even if later blocked). Deactivated warehouses keep history but take no new orders, stock-in or transfers in (422); pickers request `?active=true`. Unknown foreign key → 422, never 500. `npm run verify:data` (backend) checks these links plus the stock, reserve and balance ledgers.

## Integrations (providers)

`backend/src/modules/integrations/providers/<key>.ts` implements `Provider` (`types.ts`): `fields`, `events`, `endpoints`, `test()`, optional `push()` (outbound events) and `sync()` (manual pull/upload). Register in `catalog.ts`. External IDs (CRM deal, SAP DocEntry) live in `integration_links`.

| Provider | Direction | How |
|---|---|---|
| `payme` Payme | in | JSON-RPC Merchant API at POST `payme` (Basic `Paycom:KEY`, always HTTP 200). Account = client ID (pays debt) or `TF-…` (exact order due). Perform → `payments` row `method=payme`; cancel after perform reverts it; 12h timeout → state -1 reason 4 |
| `click` Click | in | SHOP API POST `click/prepare` + `click/complete` (form, md5 `sign_string`); same account rule, `method=click` |
| `didox` Didox (Soliq e-faktura) | out | `order.status_changed` → `shipped` creates ЭСФ 002 draft (needs client `inn`, product `ikpu` + `package_code`, `vat_rate`); user signs with E-IMZO in Didox. `GET /clients/lookup/:inn` → taxpayer card |
| `uzum_market` Uzum Market | upload | `sync()` sets FBS stock = free TradeFlow stock, match barcode/SKU title = SKU (Seller OpenAPI v2 paths — confirm in seller Swagger) |
| `moysklad` MoySklad | pull | `sync()` imports products (article/code = SKU, price ÷100) + optional stock to a warehouse code |
| `onec` 1C | in + out | POST `1c/products`, `1c/stock` (SKU / warehouse code keys); GET feeds; optional push to 1C HTTP-service |
| `sap_b1` SAP Business One | out | Service Layer: Business Partners, Orders (ItemCode = SKU), IncomingPayments |
| `powerbi` Power BI | in (+ out) | GET `feed/<dataset>` JSON; optional streaming dataset push |
| `google_sheets` Sheets/Excel | in | GET `feed/<dataset>` CSV (`=IMPORTDATA`) |
| `bitrix24`, `amocrm` | out | leads, companies, deals/sdelki with amount; status/payment as timeline notes |
| `spot2d` Spot2D | in + upload | 7 `;`-CSV files (`spot2d/<file>`), `sync()` uploads multipart |
| `iiko` iikoCloud | pull | `sync()` imports nomenclature → products by SKU |
| `telephony` PBX | in | POST `call` (JSON/form, common aliases) → calls, client match by last 9 digits, lead for unknown |
| `telegram` | in + out | staff chat gets events. `POST telegram` is the outlet bot: `/start CODE` links a chat, a sale is created through `orders.create` (discount 0, note `Telegram`), and akt sverki reads the client ledger. The Telegram `update_id` is claimed in the same transaction before the order, so a retry does not create a second one. The bot reply is sent after commit |
| `webhook` | out | signed JSON (Zapier, Make, n8n) |
| `eskiz` Eskiz SMS | out | SMS to client phone (998XXXXXXXXX) on shipped / delivered / payment |

Payment links (`GET /payments/links`, `checkout.ts`) build Payme/Click checkout URLs for every active payment integration. Online payments never come from the manual form (`POST /payments` accepts cash/card/transfer only); provider transactions live in `payment_transactions` (`UNIQUE(provider, external_id)`).

## Boundaries

- Rules live in `service.ts`. SQL lives in `repository.ts`. Router = parse + authz + call + status code.
- FE route file (`app/**/page.tsx`) = metadata + one feature component. Logic in `features/<domain>`.
- `shared/ui` = dumb primitives (Button, Field, Modal, Page, Badge, States, SearchSelect). `shared/lib` = `api`, `useApi`, `usePaged`, `format`, `status`.
- Pickers over growing tables (clients, products, warehouses) use `SearchSelect` / `WarehouseSelect` (server search, 20 rows per query). Never load a whole table into a `<select>` with `?limit=200` — it silently drops rows past the limit.
- `useApi` keeps a small in-memory cache per path (stale-while-revalidate): revisiting a screen renders the last data at once and refreshes in the background. Login/logout do a full page load, which clears it.
- Inline row selects that PATCH (courier, lead status) keep the picked value optimistically and revert with an `Alert` on error.
- Backend `keepAliveTimeout` (65 s) must stay above the idle timeout of the proxy in front, or reused sockets reset and the proxy returns 500.
- Cross-domain import only service → other repository (e.g. orders → stock, clients, deliveries). Never router → router.
- No god files (> ~300 lines → split by sub-screen), no circular imports, no packages "for scale", no second state lib, no copy-paste types drifting from API.

## Adding a module

1. `TASKS.md` line. 2. Migration `backend/migrations/00N_<name>.sql`. 3. `modules/<name>/{repository,router}.ts` (+ `service.ts` if multi-table rule). 4. Mount in `app.ts` (secured unless public). 5. `features/<name>/` + `app/dashboard/<name>/page.tsx` + nav item in `features/shell/Shell.tsx`. 6. Add rows to the UI matrix in `docs/TESTING.md`.
