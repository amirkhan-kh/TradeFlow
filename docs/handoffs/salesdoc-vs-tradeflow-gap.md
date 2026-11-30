# TradeFlow vs SalesDoc (Sales Doctor) — gap analysis + roadmap

**Status:** analysis only (no code in this handoff).  
**Reference:** screen recording `Дашборд - Google Chrome 2026-11-29 15-22-38.mp4` → `flaviskg.salesdoc.io` (SalesDoc / Sales Doctor, live dealer deploy).  
**Date:** 2026-11-30.  
**TradeFlow truth:** `docs/ARCHITECTURE.md`, modules under `backend/src/modules/*`, UI under `frontend/src/features/*`.

---

## 1. Verdict

| Axis | SalesDoc | TradeFlow today |
|---|---|---|
| Product center | Field SFA / DMS (visits, GPS, plans, trips, deep warehouse docs) | B2B distribution CRM + WMS + AI + integrations hub |
| Feature overlap | — | **~40–50%** of SalesDoc surface |
| TradeFlow ahead | — | Hard domain invariants, multi-warehouse WMS + audits, Payme/Click/Didox, 15+ ERP/CRM connectors, 5 insight agents + LLM chat, i18n (5 langs) |
| TradeFlow behind (critical) | — | GPS/live agents, visits/photo, trips (рейсы), returns/exchanges, lots, territory/catalog settings, report constructor, supplier/AP finance |

**Positioning to win:** keep TF’s invariant + AI + integration edge; close field logistics and warehouse documents; add **AI trip planning** (SalesDoc has trips, not AI optimize) so TF is broader and more optimal for large brands.

```mermaid
flowchart LR
  subgraph sd [SalesDoc_center]
    Visits --> GPS
    Plans --> Visits
    Trips --> Deliver
    WarehouseDocs --> Stock
  end
  subgraph tf [TradeFlow_center]
    Orders --> StockReserve
    StockReserve --> Ship
    Ship --> Delivery1to1
    AI[Insights_LLM] --> Ops
    Integrations --> External
  end
```

---

## 2. What the video shows (SalesDoc inventory)

Top nav: Supervisor · Sales · Finance · Reports · Cash (Касса) · GPS.  
Sidebar: Plans · Orders · Warehouse · Clients · Team · Audit · Settings.

| Area | Concrete screens / menus seen |
|---|---|
| Supervisor | Day order total; KPI cards: visits plan/fact %, successful visits, GPS visits %, photo reports %; category share + AKB table; filters: status, category, brand, territory, client category |
| Orders | Create order; return from shelf; exchange; orders on map; import statuses; **trips (рейсы)**; refusals |
| Warehouse | Warehouses; receipts; write-offs; adjustments; transfers; returns to suppliers; stock import; batch/lot balances; material + pivot + as-of + financial reports; unconfirmed receipts |
| Team | Agents; expeditors; sales team; supervisors; KPI setup (agent/supervisor/expeditor); tasks; employee balance; product distribution |
| Sales | By category; by territory (AKB/OKB); client segment pie (Retail / HoReCa / Wholesale); orders/cancellations trend; Excel |
| Finance | Period sales; debt donuts; balance; debts by territory |
| Cash | Client payments; reconciliation; debts; suppliers + AP; expenses; cash flow; P&L; business balance |
| Reports | Orders by agents; sales by clients/products; returns; visits; inventory; RFM; report constructor; Excel export |
| GPS | Yandex map; agent pins; online / waiting / offline / sleeping; battery %; accuracy; last seen |
| Settings | Company profile; territories; categories; client types; price types; rejection/return reasons; photo categories; bonuses; UoM; users; partners |

---

## 3. TradeFlow today — matching parts (how they work)

### 3.1 Orders → stock → delivery (HAS — core pipeline)

```
new → confirmed (reserve stock)
    → shipped (consume reserve, stock out, client balance += total, create delivery ± courier)
    → delivered
    or cancelled (release reserve if from confirmed)
```

- **Invariant:** credit limit on create; stock never negative; money `NUMERIC(14,2)`.
- **Files:** `backend/src/modules/orders/{service,router,repository}.ts`, `frontend/src/features/orders/*`, `docs/ARCHITECTURE.md` invariants 1–3.
- **vs SalesDoc:** no order type (sale/return/exchange), no map, no trip batching, filters = status chips + text search only (`OrdersList.tsx`).

### 3.2 Deliveries / courier ≈ expeditor (PARTIAL)

- Created 1:1 with order on `shipped` (`deliveries.ensure`).
- Statuses: `pending` → `on_route` → `delivered` | `failed`.
- Reassign: `PATCH /deliveries/:id` `{ courier_id }`; role `courier` via `assertAssignee`.
- Optional free-text `vehicle`; KPIs on Agents page.
- **Files:** `backend/src/modules/deliveries/*`, `frontend/src/features/deliveries/DeliveriesView.tsx`.
- **Gap:** no multi-stop trip, no fleet master, no VRP, `failed` does not restock, no refusal reason catalog.

### 3.3 Warehouse / stock (HAS core, PARTIAL docs)

| Capability | TradeFlow |
|---|---|
| Warehouses CRUD | HAS — `warehouses/*`, `WarehousesView.tsx` |
| Stock balance `(warehouse, product)` | HAS — `stock` table + CHECK qty/reserve |
| in / out / transfer | HAS — `POST /stock/movements`; UI `StockView.tsx` |
| adjust | PARTIAL — audit approve + integration sync only |
| Receipts / write-offs as documents | MISSING — only movement types + note |
| Lots / batches | MISSING |
| Stock import | HAS — MoySklad / 1C / `imports.setStockBySku` |
| Audits count → approve → adjust | HAS — stronger than typical SFA |

### 3.4 Clients / finance (PARTIAL vs SalesDoc Касса)

- Client CRUD, `region` free text, segment A/B/C, credit limit, balance.
- Payments cash/card/transfer + Payme/Click; client ledger ≈ акт сверки (`ClientDetail` + `clients/repository.ledger`).
- Finance dashboard: sold / collected / receivables / overlimit.
- **Missing:** suppliers, AP, expenses, P&L, cash flow statement, debts-by-territory screen.

### 3.5 Team / plans (PARTIAL)

- Roles: `admin | manager | agent | courier | auditor` (`shared/lib/roles.ts`).
- Agent `monthly_plan` = **revenue** plan, not visit plan.
- Staff UI: `/dashboard/staff`, activity log, token_version session revoke.
- **Missing:** supervisor hierarchy, visit plans, tasks, employee balance, product distribution to agents, configurable KPI dictionary.

### 3.6 Dashboard / sales analytics (PARTIAL)

- Overview: daily totals, status mix, regions, top products, KPIs (`dashboard/router.ts`, `Overview.tsx`).
- API returns `categories` but UI does not fully render category share like SalesDoc.
- AKB soft: per-agent `active_clients` this month (`agents/router.ts`) — no firm-wide AKB/OKB report.
- Excel / pivot: MISSING (task `2.3`); BI via Power BI / Sheets feeds instead.

### 3.7 AI + integrations (TradeFlow ahead)

- Insights 5 agents + `/dashboard/assistant` LLM (Gemini), read-only tools; write `create_audit`.
- Logistics tools: late/failed lists, courier open load (`agent-chat/tools/logistics.ts`) — still thin vs field SFA.
- Integrations catalog: Payme, Click, Didox, 1C, SAP B1, MoySklad, Uzum, Bitrix24, amoCRM, iiko, Spot2D, telephony, Telegram, webhook, Eskiz, Power BI, Sheets.

### 3.8 Schema note

`backend/migrations/001_init.sql` … `006_agent_chat.sql`: **no** `visits`, `trips`, `territories`, `gps_points`, `photo_reports`, `lots`, `suppliers`, `expenses`. Geo coords absent on clients/users.

---

## 4. Gap matrix (SalesDoc → TradeFlow)

Legend: **HAS** · **PARTIAL** · **MISSING**

### 4.1 Orders / logistics

| Feature | Status |
|---|---|
| Create order + status machine | HAS |
| Rich filters (territory, agent, supervisor, type) | PARTIAL |
| Returns from shelf / exchanges | MISSING |
| Orders on map | MISSING |
| Trips / routes (рейсы) | MISSING |
| Import orders / statuses | MISSING |
| Refusals catalog | PARTIAL (`failed` + note) |
| Expeditors / fleet | PARTIAL (`courier` role) |

### 4.2 Warehouse

| Feature | Status |
|---|---|
| Warehouses CRUD | HAS |
| Transfers | HAS |
| Stock import (integrations) | HAS |
| Receipts / write-offs / adjustments as docs | PARTIAL |
| Returns to suppliers | MISSING |
| Lots / batches | MISSING |
| Material / pivot / as-of / warehouse financial / unconfirmed receipts | MISSING |
| Recommended stock | PARTIAL (`min_stock` + Insights cover) |

### 4.3 Field force / GPS

| Feature | Status |
|---|---|
| Live GPS monitoring | MISSING |
| Map (Yandex/Leaflet) | MISSING |
| Visits plan vs fact | MISSING |
| Photo reports | MISSING |
| Agent presence (online/battery/accuracy) | MISSING |

*(Planned thin slice already: `TASKS.md` **2.2** Mobile agent PWA — route, visit, photo.)*

### 4.4 Sales / supervisor KPIs

| Feature | Status |
|---|---|
| Order totals / status / region charts | HAS |
| Category share UI + AKB/OKB | PARTIAL |
| Visit / GPS / photo KPI cards | MISSING |
| Client channel Retail/HoReCa/Wholesale | MISSING (have A/B/C) |
| Excel export / report constructor | MISSING (**2.3**) |

### 4.5 Finance / cash / settings

| Feature | Status |
|---|---|
| AR + payments + ledger | HAS |
| Online Payme/Click | HAS (ahead) |
| Debts by territory report | PARTIAL |
| Suppliers / AP / expenses / P&L / CF | MISSING |
| Territories / price types / reason catalogs / company profile | MISSING |

---

## 5. Roadmap — beat SalesDoc (phased)

**Default strategy:** logistics-first foundation → field force → trips with AI optimize → warehouse documents → finance/reports. Keep stack lock (`docs/STACK.md`). One `TASKS.md` line per session.

### Phase 0 — Foundation (unlocks maps, filters, AKB)

| ID | Work | Touches |
|---|---|---|
| **6.0a** | Territory master (`territories`) + client/user FK; migrate free-text `region` | migration, `clients`, `users`, pickers |
| **6.0b** | Geo: `lat/lng` on clients (+ optional warehouses); address geocode stub | migration, clients API/UI |
| **6.0c** | Catalogs: product category, client type/channel, rejection & return reasons | migration, settings UI |
| **6.0d** | Company profile settings | migration, `/dashboard/settings` |

### Phase 1 — Field force (SalesDoc parity core)

| ID | Work | Notes |
|---|---|---|
| **6.1a** / **2.2** | Visits: plan day route, check-in, outcome | Align with existing task **2.2** |
| **6.1b** | GPS points + presence (battery, accuracy, online/waiting/offline/sleeping) | Mobile ping + web monitor |
| **6.1c** | Photo reports (categories from 6.0c) | Storage + visit detail |
| **6.1d** | Supervisor KPI cards: visit/GPS/photo/success % | Dashboard widgets |
| **6.1e** | Map UI: orders + agents (Leaflet first; Yandex later if permit) | `/dashboard/gps` |

### Phase 2 — Trips (рейсы) — exceed SalesDoc

| ID | Work | Notes |
|---|---|---|
| **6.2a** | `trips` + `trip_stops` (order/delivery sequence, courier, vehicle, date) | Replace 1:1 mental model for batch days |
| **6.2b** | UI: build trip from pending deliveries; status on_route/done | `features/trips` |
| **6.2c** | **AI route optimize** (LLM/heuristic + distance matrix) — TF differentiator | Insights logistics write path |
| **6.2d** | Failed delivery → optional restock / return-to-warehouse path | Preserve stock invariant |

### Phase 3 — Warehouse documents + lots

| ID | Work |
|---|---|
| **6.3a** | Document types: receipt, write-off, adjustment (confirm workflow) wrapping `stock_movements` |
| **6.3b** | Supplier entity + returns to supplier |
| **6.3c** | Lots/batches + optional FEFO; stock-as-of-date report |
| **6.3d** | Material / warehouse financial / pivot exports (ties **2.3**) |

### Phase 4 — Returns / exchanges / order types

| ID | Work |
|---|---|
| **6.4a** | Order types: sale, shelf_return, exchange; reason FK |
| **6.4b** | Stock reverse on return; credit note / balance rules |
| **6.4c** | Bulk import order statuses (CSV) |

### Phase 5 — Finance depth + reports

| ID | Work |
|---|---|
| **6.5a** | Suppliers AP + supplier payments |
| **6.5b** | Expenses + simple P&L + cash movement report |
| **6.5c** | Debts by territory screen; AKB/OKB sales reports |
| **6.5d** / **2.3** | PIVOT builder + Excel export |
| **6.5e** / **2.1** | Telegram bot orders + akt (outlet self-service) |

### Phase 6 — Differentiation polish

| ID | Work |
|---|---|
| **6.6a** | Multi-price lists / price types |
| **6.6b** | Configurable KPIs per role; supervisor→agent hierarchy |
| **6.6c** | Logistics agent write actions (assign courier, draft trip) — after **5.6c** |
| **6.6d** | Mobile parity for visits/GPS/trips (`tradeflow-mobile` + Contabo API) |

---

## 6. Suggested build order (first 8 sessions)

1. **6.0a** territories  
2. **6.0b** lat/lng  
3. **6.1a / 2.2** visits MVP (check-in without full GPS polish)  
4. **6.1b–c** GPS + photo  
5. **6.1e** map monitor  
6. **6.2a–b** trips CRUD + UI  
7. **6.2c** AI route optimize  
8. **6.3a** warehouse receipt/write-off docs  

Parallel when free: **2.3** Excel/PIVOT, **2.1** Telegram, **5.6c** logistics write actions.

---

## 7. Out of scope / permits

- Second map SDK (Yandex) → `Need permit` if paid keys.  
- New npm packages (routing engines, heavy GIS) → `Need permit`.  
- Docker / prod reseed / deploy → only when prompt allows.  
- Do not break invariants in `docs/ARCHITECTURE.md`.

---

## 8. Related existing tasks

| Task | Relation |
|---|---|
| **2.1** Telegram bot | Phase 5 outlet channel |
| **2.2** Mobile agent PWA | Phase 1 field force |
| **2.3** PIVOT + Excel | Phase 3–5 reports |
| **5.6a** Logistics *agent* gap | Agent tools only; this doc is product-wide SFA/DMS gap |
| **5.6c** (planned) Logistics write | After trips exist, wire assign/draft trip |

---

## 9. Done definition for this analysis

- [x] Video modules inventoried  
- [x] TradeFlow HAS/PARTIAL/MISSING mapped with paths  
- [x] Phased roadmap with TASKS IDs **6.0–6.6**  
- [ ] Implementation — separate sessions, one `TASKS.md` line each  
