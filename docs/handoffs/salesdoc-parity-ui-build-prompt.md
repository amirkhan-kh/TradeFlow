# Handoff prompt — SalesDoc parity UI (TradeFlow to‘liq qurish)

Paste / open as the **first message** of a new agent session in the **tradeflow** web repo  
(`/Users/amirxon/Desktop/SeriusSoft/tradeflow`).

Source of truth:

- Gap matrix: `docs/handoffs/salesdoc-vs-tradeflow-gap.md`
- Roadmap IDs: `docs/TASKS.md` lines **6.0a … 6.6d** (+ existing **2.1**, **2.2**, **2.3**)
- Rules: root `AGENTS.md` / `CLAUDE.md` · `docs/ARCHITECTURE.md` · `docs/FRONTEND.md` · `docs/BACKEND.md` · `docs/STACK.md` (LOCKED)
- Reference product (do not copy brand/assets): SalesDoc / Sales Doctor — `flaviskg.salesdoc.io` (field SFA/DMS used by large brands). Goal: **same jobs, clearer Uzbek CRM UI, then better** (AI trips, hard stock/credit invariants, existing integrations).

---

## ⚠️ Session rules (o‘qib ishlat)

1. **One session = one `TASKS.md` line.** Mark `[~]` → do → verify → `[x]` or `[!]`. Fat scope → split; do not implement 6.0–6.6 in one chat.
2. Start each session: read this prompt **section for that ID only** + gap doc § matching phase + nearest existing feature (copy patterns).
3. New table/endpoint/screen → run `docs/skills/02-architect.md` plan (≤10 lines) before code.
4. Stack lock: Next.js 16 + Tailwind v4 · Express 5 + zod · PostgreSQL raw SQL. **No** new UI kit, state lib, ORM, map package without `Need permit:` (Leaflet OK if already allowed by user for that task; Yandex paid key → permit).
5. UI copy: Uzbek Latin keys via `useT()` / `messages/*.ts` (ru/en/ky). Patterns: `PageHeader` → filters → `Table`/`KpiCard` → `Pagination`; every screen **loading · empty · error**; labels/aria on controls.
6. Never break invariants: stock ≥0 + reserve, order state machine, credit limit, payment→balance, audit approve, money NUMERIC(14,2), integrations outbox.
7. No `git commit` / push / deploy / `npm install` / Docker unless user prompt says so.
8. Done report: `Did` / `Files` / `Check` / `Next` (`docs/CAVEMAN.md`). Check = typecheck in touched packages + task-relevant tests.

**Shell nav today** (`features/shell/Shell.tsx`): Asosiy · Savdo · Ombor · Logistika va moliya · Sozlamalar.  
**Add/extend** as modules land (do not dump all links until screens exist):

| New route | Nav group | Label (uz key) |
|---|---|---|
| `/dashboard/settings` | Sozlamalar | Kompaniya |
| `/dashboard/settings/territories` | Sozlamalar | Hududlar |
| `/dashboard/settings/catalogs` | Sozlamalar | Kataloglar |
| `/dashboard/gps` | Logistika | GPS monitoring |
| `/dashboard/visits` | Savdo / Logistika | Tashriflar |
| `/dashboard/trips` | Logistika | Reyslar |
| `/dashboard/warehouse-docs` | Ombor | Ombor hujjatlari |
| `/dashboard/suppliers` | Moliya | Yetkazuvchilar |
| `/dashboard/reports` | Asosiy | Hisobotlar |

---

## Product goal (one sentence)

Build TradeFlow screens so a supervisor can run **field sales + last-mile logistics + warehouse documents + AR/AP reports** as on SalesDoc, with TradeFlow’s cleaner CRM UX and stronger stock/money rules — then exceed with **AI trip optimize**.

---

## Global UI standards (every new screen)

- Language: all strings through i18n; status via `shared/lib/status`; money/dates via `format`.
- List: search + chips/filters + table + pagination (`usePaged`); Excel button only after **2.3/6.5d** exists.
- Forms: `Modal` or dedicated page; `Field` labels; submit disabled while saving; show `ApiError.message`.
- Mobile 375 + desktop 1280; Lucide icons only.
- Map screens: full-bleed map + right (or bottom on mobile) agent/order list; date filter; status legend.
- KPI cards: number + % vs plan + short subline (plan/fact) — match SalesDoc supervisor density but keep TradeFlow glass/navy palette (no purple/cream AI-slop).
- Add TESTING.md matrix rows for each new screen (S1 loading / S2 empty / S3 data).

---

# PHASE 0 — Foundation (TASKS 6.0a–6.0d)

## Prompt block — `6.0a` Territories

```
Task: docs/TASKS.md [ ] 6.0a — mark [~].

Build territory master data and wire it into clients/users/filters.

Backend:
- Migration: table territories (id, name, code nullable unique, parent_id nullable self-FK, active bool, created_at).
- CRUD API under modules/territories (or settings/territories): list ?q&active, create, patch, soft-deactivate.
- clients.territory_id FK nullable; users.territory_id nullable (agents/managers). Backfill: map distinct clients.region / users.region text → territories rows where possible; keep region text as display fallback until UI migrated.
- Orders/clients/agents list endpoints: accept ?territory_id= filter; return territory_name.

Frontend UI:
- /dashboard/settings/territories — list + "Hudud qo'shish" modal (name, code, parent optional, active).
- Clients list/detail + Staff form: Territory SearchSelect (not free-text only). Region free text may remain as address hint OR deprecate in form once FK required for new rows — prefer FK + optional address line.
- OrdersList + AgentsView + DeliveriesView: add Territory filter chip/select.
- Shell: Sozlamalar → Hududlar.

Check: BE+FE typecheck; smoke create territory → assign client → filter orders by territory.
Invariants: untouched stock/orders machine.
Next: 6.0b.
```

## Prompt block — `6.0b` Geo coordinates

```
Task: 6.0b [~].

- Migration: clients.lat, clients.lng (double precision nullable); optional warehouses.lat/lng.
- PATCH client accepts lat/lng; validate ranges; clear with null.
- Clients UI: detail/edit fields "Kenglik" / "Uzunlik" + optional "Xaritada belgilash" placeholder button (full map picker can wait for 6.1e — for now number inputs OK).
- List API may return lat/lng for map consumers.
- No map package yet unless already in repo.

Check: typecheck; client update lat/lng persists.
Next: 6.0c.
```

## Prompt block — `6.0c` Catalogs

```
Task: 6.0c [~].

Catalog tables (active flag each):
- product_categories (name unique)
- client_channels (name: e.g. Do'kon, HoReCa, Opt, Supermarket — seed Uzbek labels)
- refusal_reasons (name, kind: order|delivery|visit)
- return_reasons (name)
- photo_report_categories (name) — used by 6.1c

API: CRUD admin/manager; GET list for pickers (active only).
Products: optional category_id FK (keep category text sync or migrate distinct products.category → rows).
Clients: channel_id FK (segment A/B/C stays separate).

UI: /dashboard/settings/catalogs — tabs per catalog; simple table + add/edit modal.
Order/delivery fail flows later bind refusal_reasons.

Check: typecheck; create category → product picker shows it.
Next: 6.0d.
```

## Prompt block — `6.0d` Company profile

```
Task: 6.0d [~].

- Table company_profile (singleton id=1): legal_name, brand_name, phone, email, address, region_text, director, bank_details, inn optional.
- GET/PATCH /settings/company (admin).
- UI: /dashboard/settings — form PageHeader "Kompaniya profili", save button, loading/error.
- Shell link "Kompaniya".

Check: typecheck; patch round-trip.
Next: 6.1a (or 2.2 if mobile session).
```

---

# PHASE 1 — Field force + GPS (6.1a–6.1e · aligns 2.2)

## Prompt block — `6.1a` Visits MVP

```
Task: 6.1a [~] (coordinate with TASKS 2.2 mobile PWA — same API).

Data:
- visits: id, agent_id, client_id, planned_at date, status (planned|done|skipped|failed), outcome text, refusal_reason_id null, checkin_at, lat, lng, created_at.
- Optional visit_plan_day: agent_id + date + ordered client ids (or just ordered visits).

API:
- GET /visits ?agent_id&date&status&territory_id
- POST /visits (plan one or bulk)
- PATCH /visits/:id check-in / complete / skip (agent own or manager)

UI web (supervisor/manager):
- /dashboard/visits — date picker, agent filter, territory filter, table: agent, client, plan time, status, outcome.
- "Reja qo'shish" modal: agent + date + multi client SearchSelect.
- KPI strip: planned / done / skipped / success% for selected day.
Agent role: list own visits for day; actions Complete / Skip (modal reason).

Empty: "Bugun tashrif yo'q". Mobile app consumes same API (2.2).

Check: typecheck; plan visit → complete → KPI updates.
Invariants: no stock change on visit alone.
Next: 6.1b.
```

## Prompt block — `6.1b` GPS presence

```
Task: 6.1b [~].

- Table agent_locations: user_id PK/FK, lat, lng, accuracy_m, battery_pct, status (online|waiting|offline|sleeping), recorded_at.
- POST /agents/location (agent/courier auth) upsert; rate-limit sensible.
- GET /agents/locations ?status (manager+) list for map.

Derive status server-side from recorded_at age if client omits (e.g. >15m offline, >2h sleeping) — document thresholds in code comment.

UI pieces needed by 6.1e: API ready; optional thin /dashboard/gps stub list (name, status badge, battery, last seen) without map yet.

Check: typecheck; POST location → GET shows row.
Next: 6.1c.
```

## Prompt block — `6.1c` Photo reports

```
Task: 6.1c [~].

- photo_reports: id, visit_id nullable, agent_id, client_id, category_id, caption, image_url (or storage key), created_at.
- Storage: local/uploads or existing static path for MVP; document; no new cloud SDK without permit.
- POST multipart or base64 MVP; GET list filters date/agent/client/category.

UI:
- Visit detail or Visits row action "Foto" → upload + category select.
- /dashboard/visits photos tab or filter "Foto bor".
- Supervisor KPI later counts reports vs visits (6.1d).

Check: typecheck; upload appears in list.
Next: 6.1d.
```

## Prompt block — `6.1d` Supervisor KPI cards

```
Task: 6.1d [~].

Extend GET /dashboard (or /dashboard/supervisor) for selected date + territory filters:
- visits_plan_pct (fact/plan)
- successful_visits_pct
- gps_visits_pct (visits with checkin lat or matching location ping)
- photo_reports_pct
- day_order_total (existing daily sales)

UI: Dashboard Overview top-right 4 KpiCards (red/accent per design system — use existing KpiCard, not SalesDoc clone colors blindly). Filters: date, territory, status (reuse chips).

Show category share table if API already returns categories (wire Overview — currently underused).

Check: typecheck; with seed/demo visits KPIs non-crash empty zeros.
Next: 6.1e.
```

## Prompt block — `6.1e` Map monitor `/dashboard/gps`

```
Task: 6.1e [~]. Need permit if adding leaflet/react-leaflet (or use iframe static map). Prefer one lightweight map lib with permit in user message.

UI layout:
- Full height under Shell.
- Map: agent pins colored by presence status; click → popup name, battery, accuracy, last seen.
- Optional layer: clients with open orders / pending deliveries (needs lat/lng from 6.0b).
- Right panel desktop / bottom sheet mobile: agent list with status checklist counts (online/waiting/offline/sleeping) like SalesDoc GPS.
- Date/time label; refresh button or 30s poll via useApi reload.

Nav: Logistika → GPS monitoring.

Check: typecheck; page loads empty agents without throw; with locations pins render.
Next: 6.2a.
```

---

# PHASE 2 — Trips / рейсы (6.2a–6.2d)

## Prompt block — `6.2a` Trips schema + API

```
Task: 6.2a [~].

tables:
- trips: id, number, trip_date, courier_id, vehicle text, status (draft|on_route|done|cancelled), warehouse_id nullable, notes, created_at
- trip_stops: id, trip_id, position int, delivery_id FK unique-per-active, status (pending|done|failed), note

API:
- CRUD trips; add/remove/reorder stops; start trip → deliveries on_route; complete stop → delivery delivered/failed.
- List ?date&courier_id&status.

Do not break 1:1 delivery per order; trip only groups deliveries.

Check: API smoke create trip + 2 stops.
Next: 6.2b UI.
```

## Prompt block — `6.2b` Trips UI

```
Task: 6.2b [~].

/dashboard/trips:
- List by date: number, courier, stop count, status, actions.
- Create wizard: pick date + courier + multi-select pending deliveries (show client, region/territory, weight if any) → ordered list drag or up/down.
- Detail: timeline of stops; buttons Start / Complete stop / Fail stop (reason from refusal_reasons).
- DeliveriesView: show trip number link if assigned.

Nav: Reyslar.

Check: typecheck; UI create → start → complete stop updates delivery.
Next: 6.2c.
```

## Prompt block — `6.2c` AI route optimize

```
Task: 6.2c [~].

Differentiator vs SalesDoc:
- POST /trips/:id/optimize — reorder stops using client lat/lng (nearest-neighbor or 2-opt heuristic; optional LLM only for explanation text, not as sole router).
- Button on trip detail "Marshrutni optimallashtirish" (manager).
- Show before/after order; user Confirm applies positions.
- If missing coords: 422 clear Uzbek message which clients lack lat/lng.

Insights logistics agent may call same service later (6.6c).

Check: typecheck; optimize changes positions when coords exist.
Next: 6.2d.
```

## Prompt block — `6.2d` Failed delivery restock

```
Task: 6.2d [~].

When delivery → failed (and optional flag restock=true):
- Reverse stock for that order's shipped goods (in movement, release client balance impact per ARCHITECTURE — design carefully with architect skill; must not double-pay).
- Prefer explicit service path + tests; document state rules in ARCHITECTURE.md amendment if needed.

UI: Fail modal checkbox "Omborga qaytarish" + reason.

Check: invariant tests stock/balance; typecheck.
Next: 6.3a.
```

---

# PHASE 3 — Warehouse documents + lots (6.3a–6.3d)

## Prompt block — `6.3a` Warehouse documents UI+API

```
Task: 6.3a [~].

Replace "note-only" mental model with documents that still write stock_movements inside tx:

- warehouse_docs: type receipt|writeoff|adjustment, status draft|confirmed|cancelled, warehouse_id, number, note, created_by, confirmed_at
- warehouse_doc_lines: product_id, qty, (for adjustment signed qty)

Confirm → call existing stock service in/out/adjust with idempotency_key=doc id.

UI /dashboard/warehouse-docs:
- Tabs by type; list; create draft modal; line editor; Confirm button (confirm()).
- StockView keeps quick transfer; link "Hujjatlar" to this page.

Check: confirm receipt increases stock; cancel draft no stock change.
Next: 6.3b.
```

## Prompt block — `6.3b` Suppliers + returns

```
Task: 6.3b [~].

- suppliers CRUD; supplier_id on receipt docs; supplier_returns doc type or separate table → stock out + AP note later.
- UI /dashboard/suppliers list/detail; return modal from warehouse-docs.

Check: typecheck; return decreases stock.
Next: 6.3c.
```

## Prompt block — `6.3c` Lots / as-of

```
Task: 6.3c [~].

- lots: product_id, warehouse_id, lot_code, expires_at, qty
- movements optionally reference lot_id; FEFO on out when lots exist
- Report UI: "Qoldiq sana bo'yicha" date picker → table product/warehouse/qty reconstructed from movements (or snapshots if you add snapshot job — prefer movements replay for MVP)

Check: typecheck; expiry visible; as-of query returns.
Next: 6.3d.
```

## Prompt block — `6.3d` Warehouse reports + pivot hook

```
Task: 6.3d [~] (ties 2.3).

UI reports under /dashboard/reports or warehouse-docs/reports:
- Material movement report (date range, warehouse)
- Warehouse stock value
- Export CSV MVP if Excel lib needs permit — CSV OK without new package

Wire into 2.3 PIVOT when that task runs.

Check: typecheck; CSV download works.
Next: 6.4a.
```

---

# PHASE 4 — Returns / exchanges / import (6.4a–6.4c)

## Prompt block — `6.4a–c` Order types + import

```
Tasks: 6.4a then 6.4b then 6.4c — separate sessions.

6.4a UI+API:
- orders.type: sale|shelf_return|exchange (default sale)
- OrderForm: type select; return/exchange requires return_reason_id; lines for exchange = return lines + replace lines (keep UX simple: two sections).
- OrdersList filter by type; badges.

6.4b:
- shelf_return confirmed/shipped path restocks and reduces client balance (architect carefully).
- Tests for stock + balance.

6.4c:
- Admin CSV import order status updates (order number + new status); dry-run preview UI table then Commit.
- Same pattern optional for visits later.

Orders submenu mental model (SalesDoc): keep single Orders page with actions Create sale / Create return / Create exchange / Import statuses — not separate frameworks.

Check per subtask: typecheck + relevant API tests.
Next: 6.5*.
```

---

# PHASE 5 — Finance depth + reports (6.5 · 2.1 · 2.3)

## Prompt block — `6.5a–b` AP + expenses + P&L

```
Separate sessions:

6.5a Suppliers AP:
- supplier_balances / supplier_payments
- UI suppliers detail: balance, payment form (mirror client finance)
- Finance nav section "Yetkazuvchilar"

6.5b Expenses + simple P&L:
- expenses (date, category, amount, note)
- Report page: period sales − COGS proxy (products.cost * qty) − expenses = rough P&L; cash movement list (payments in vs expenses/supplier payments)

UI must show loading/empty/error; money format so'm.
```

## Prompt block — `6.5c` Debts by territory + AKB/OKB

```
Task: 6.5c [~].

- Report API: debts grouped by territory (balance sum, client count)
- Sales by territory: AKB (clients with sale in period), OKB (all clients in territory)
- Sales by category table + channel pie (client_channels)

UI /dashboard/reports/sales and /dashboard/reports/debts — tables + Excel/CSV when 2.3 ready.

Dashboard Sales-like view from video: category table + territory table + channel donut — implement as Reports or extend Overview tabs.
```

## Prompt block — `2.3` / `6.5d` PIVOT + Excel

```
Task: 2.3 [~] (also 6.5d).

- /dashboard/reports/builder: pick dataset (orders, stock movements, payments, visits), rows/cols/values, date range → HTML pivot table
- Export Excel — Need permit if sheetjs/exceljs; else CSV + document permit

Copy SalesDoc "Отчет конструктор" job, TradeFlow UI patterns.
```

## Prompt block — `2.1` / `6.5e` Telegram bot

```
Task: 2.1 [~].

Outlet Telegram: create order + akt sverki (reuse client ledger).
Not primary web UI — bot flows; web may show link status on integrations.
Follow existing telegram provider patterns in integrations/.
```

---

# PHASE 6 — Differentiation (6.6a–6.6d)

## Prompt block — `6.6a` Price lists

```
price_lists + prices (product_id, list_id, price); client.price_list_id; OrderForm uses list price.
UI: Settings → Narx turlari; Products show prices per list.
```

## Prompt block — `6.6b` KPI config + hierarchy

```
- manager_agents (supervisor_id, agent_id)
- kpi_definitions per role (metric key, plan source)
- UI: Team settings KPI setup pages (agent/courier/manager) — plans editable; AgentsView respects hierarchy filter for managers.
```

## Prompt block — `6.6c` Logistics agent writes

```
After trips exist: Insights/actions assign_courier, draft_trip (selected delivery ids).
UI: Insights cards + Assistant confirm.
Reuse insights actions pattern from create_audit.
```

## Prompt block — `6.6d` Mobile parity

```
tradeflow-mobile repo: consume visits/GPS/trips/photo APIs; Contabo same API as docs/handoffs/mobile-parity-web-agents-prompt.md.
Web ships API first; mobile session separate.
```

---

# Suggested first session (copy exactly)

```
You are implementing TradeFlow TASKS.md line 6.0a only.

Read first:
1. docs/handoffs/salesdoc-parity-ui-build-prompt.md → section PHASE 0 / 6.0a
2. docs/handoffs/salesdoc-vs-tradeflow-gap.md
3. AGENTS.md + docs/ARCHITECTURE.md + docs/FRONTEND.md
4. Existing clients + Shell patterns

Mark 6.0a [~]. Architect ≤10 lines. Implement territories + UI + filters. Typecheck FE+BE. Do not start 6.0b. Report Did/Files/Check/Next.
```

---

# Acceptance checklist (epic complete when)

- [ ] Supervisor sees visit/GPS/photo KPIs for a day + territory  
- [ ] `/dashboard/gps` live agent presence  
- [ ] `/dashboard/trips` multi-stop + optimize button  
- [ ] Warehouse docs confirm → stock movements  
- [ ] Return/exchange order types  
- [ ] Reports: debts by territory, AKB/OKB, CSV/Excel  
- [ ] Settings: company, territories, catalogs  
- [ ] i18n keys for all new UI; TESTING.md rows added  
- [ ] Invariants still green (`verify:data` / order-stock tests)

---

# Do not

- Clone SalesDoc visual skin or trademarks  
- One mega-PR for all phases  
- New framework or second state library  
- Call remote APIs inside DB transactions  
- Skip empty/loading/error states  
- Claim done without typecheck  

End of handoff prompt.
