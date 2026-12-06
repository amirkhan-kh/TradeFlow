# Handoff prompt — Web ni 95% dan 100% ga

Paste this file as the **first message** of a new agent session in the web repo  
`/Users/amirxon/Desktop/SeriusSoft/tradeflow`.

Pair file for the phone: `docs/handoffs/ready-100-mobile-prompt.md`.  
Do the web phases here first. The phone must not invent a second API.

Date of this prompt: 2026-12-05. Local UI `http://localhost:3001`. Local API `http://localhost:4000`. E2E UI `:3101`, e2e API `:4101`, compose project `tradeflow-e2e`. Do not point tests at `:3001` or the main database.

---

## What 100% means

100% is this list, and nothing past it.

1. A stored bonus rule changes the order: a product bonus adds a free line that still leaves the warehouse; a discount bonus lowers the total. A shelf return does not earn a bonus.
2. A unit can store a whole-number factor (`1 quti = 12 dona`). Stock stays an integer in the base unit.
3. An order can name one partner. A partner is not a supplier and does not get a balance.
4. An agent can save an order with no network. The server accepts that order once. A retry with the same id does not create a second order and does not move stock twice. Price, stock and credit are decided on the server at sync time.
5. The office can see which orders came from the phone.
6. Every new screen has loading, empty and error. Labels are i18n keys. Typecheck is green. The focused Playwright spec is green three times on `:4101`.

Not part of this 100%. Do not start them.

- State marking codes.
- Salary calculated from KPI.
- Play Store release.
- A live Payme, Click, Didox or 1C merchant account.
- Prod SSH `verify:data` (task 4.4). The host timed out. Do not loop.
- A new visual theme, a landing rewrite, or a new npm package.

---

## Session rules

1. Read `AGENTS.md`, `CLAUDE.md`, `docs/ORCHESTRATION.md`, `docs/STRICT.md`, `docs/skills/00-router.md`. Then open `docs/skills/02-architect.md` before any new table or endpoint. Voice: `.agents/skills/caveman/SKILL.md`. Chat in Uzbek. Code and this file stay normal prose.
2. One session = one phase below. Mark one new `docs/TASKS.md` line `[~]`, then `[x]` or `[!]`. Do not implement two phases in one chat.
3. Stack stays locked: Next.js 16, Tailwind v4, Express 5, zod, PostgreSQL 16 raw SQL. No ORM, no new UI kit, no new package.
4. Never break: stock `quantity >= 0`, `reserved <= quantity`, order state machine, credit limit only when `credit_limit > 0`, money `NUMERIC(14,2)`, payment and stock changes inside `tx()`, audit approve. Do not call `stock.service.move()` inside another transaction.
5. Ship date is the UTC date of the non-restock stock movement whose `reference` is the order number. A shelf return is not a sale.
6. No git commit, push, deploy, Docker, or `npm install` unless the user prompt says so. Rebuilding the local API image is allowed only when the user asked to run it, or when the phase says the e2e API must be rebuilt before Playwright.
7. E2E: from `frontend/`, `E2E_BASE_URL=http://localhost:3101 E2E_REPEAT=3 npx playwright test e2e/api/<spec>.spec.ts`. Rebuild first: `WEB_PORT=3101 API_PORT=4101 LLM_MOCK=true docker compose -p tradeflow-e2e up -d --build backend`. Docker is Kiri, socket `~/.kiri/run/docker.sock`.
8. Do not write bonus, unit, partner, task, balance, allocation, payment, transfer or restock rows on the seed database at `:4000`. Reads are fine. Browser check on `:3001` is a read, or a write only on data the spec created on `:4101`.
9. Report: `Did` / `Files` / `Check` / `Next`.

## UI bar for every phase

Copy the nearest existing screen. Do not invent a new layout.

- Page: `PageHeader`, then filters, then table or cards, then `Pagination`.
- Form: `Modal` or the existing form page. `Field` + `Input` / `SearchSelect`. Submit disabled while saving. Show `ApiError.message`.
- States: `Loading`, `Empty`, `ErrorState`.
- Strings: Uzbek Latin keys in `frontend/src/shared/i18n/messages/`. Same key must not be declared twice in one file. `ru`, `en`, `ky` filled. Backend `backend/src/core/messages.ts` only for errors and CSV headers the API translates.
- Money: `fmtMoney`. Dates: `input type="date"`, value `YYYY-MM-DD`.
- Desktop and a 375px width. Buttons keep a visible label. Icon-only buttons need `aria-label`.
- Do not restyle `features/landing` or the shell.

## Order of work

`W1a` → `W1b` → `W1c` → `W2`. `W3` is the check inside each phase, not a separate redesign.

---

# W1a — Bonus on the order

```
Task: add docs/TASKS.md line "W1a Bonus buyurtmaga yoziladi" and mark [~].

A bonus rule already exists (migration 025, module bonuses, GET /bonuses/match).
The order does not use it yet. Make create and confirm use it. Do not add a second rule table.

Rules:
- Only type=sale lines earn a bonus. shelf_return and exchange earn none.
- Match active rules for the sold product where min_qty is reached. Highest min_qty wins. One rule per sold product.
- kind=discount: add that percent on top of the order discount. The line total cannot go below 0. Cap the bonus percent at the rule (already <= 50). Store the applied percent on the order so a later read can show it.
- kind=product: add one extra order line for bonus_product_id with quantity bonus_qty, price 0, and a marker that it is a bonus line (column or line_kind). The gift still reserves on confirm and leaves stock on ship. If free stock of the gift is short at confirm, 409 and the order stays new. Do not reserve a partial gift.
- Applying the rule twice must not add a second gift line. Confirm is idempotent for the gift: if the bonus line is already there, do not insert another.
- Recalculate subtotal and total inside the same transaction as the insert. Credit check uses the final total and the existing rule (only when credit_limit > 0).
- GET order returns the bonus lines and the discount so the UI can show "Bonus" on those rows.

UI:
- Order create and order detail. After the user picks a product and a quantity, show the matched rule as text ("2 ta olsa, 1 ta bonus" or the discount). Do not let the user type a bonus the rule does not give.
- Detail: bonus lines labeled Bonus, price 0. A discount bonus shown next to the total.
- Settings → Bonuslar stays the catalog. Do not redesign it.

Tests e2e/api/bonus-on-order.spec.ts id API-BON:
- S1: product rule min_qty 2, bonus_qty 1. Order qty 2. After confirm, gift reserved 1, sold product reserved 2, total excludes the gift. Ship drops both. Second ship is 409 and stock does not move again.
- S2: qty 1 matches nothing. Discount rule lowers the total. Shelf return does not add a gift. Short gift stock on confirm is 409 and reserved stock of the sold product stays 0.
- S3: guest 401. Auditor confirm 403 if that is the existing rule. Stock and client balance after a failed confirm equal the snapshot taken before it.

Check: backend and frontend typecheck. API-BON 9/9 on :4101. Browser on :3001 opens an existing order and does not save a new one.
```

---

# W1b — Unit factor

```
Task: add docs/TASKS.md line "W1b O'lchov nisbati" and mark [~].

units today is a name catalog (migration 026). Products store the unit name. Stock quantity is an integer.

Add units.factor INTEGER NOT NULL DEFAULT 1 CHECK (factor > 0).
factor means how many base pieces are in one of this unit. dona stays 1. quti may be 12.
Do not add a second unit table. Do not allow a fractional factor. Stock stays INTEGER.

Order line:
- Accept optional unit_name. Default is the product unit.
- The stored quantity is the base integer: entered quantity × factor.
- Reject a unit that is missing or inactive with the existing 422 "O'lchov birligi topilmadi yoki faol emas".
- Show both the entered amount and the base amount on the order ("2 quti · 24 dona").
- Warehouse stock, reserve and ship use the base integer only. Lots do not change.

UI:
- Kataloglar → O'lchov birliklari: edit factor. dona factor is locked at 1.
- Product form keeps the unit select.
- Order line: quantity plus the unit name. Helper text shows the base count before save.

Tests e2e/api/unit-factor.spec.ts id API-UFC:
- S1: quti factor 12. Order enters 2 quti. Stored quantity 24. Confirm reserves 24. Stock never stores 2.
- S2: factor 0 is 422. Unknown unit is 422. Changing dona away from 1 is 422. An order already stored as 24 stays 24 if the factor later changes.
- S3: guest 401. Auditor cannot edit the catalog (403). A failed save does not change stock.

Check: typecheck both packages. API-UFC 9/9 on :4101. Browser opens the unit chip and does not save on the seed DB.
```

---

# W1c — Partner on the order

```
Task: add docs/TASKS.md line "W1c Hamkor buyurtmada" and mark [~].

partners is a card only (migration 027). It is not a supplier and has no balance.

Add orders.partner_id INTEGER NULL REFERENCES partners(id).
No money column. No stock column. Confirm, ship and payment ignore partner_id.

API:
- POST and PATCH order accept partner_id or null.
- Unknown id is 404 "Hamkor topilmadi". An inactive partner is 422 "Hamkor topilmadi yoki faol emas".
- List and detail return partner_id and partner_name.
- Suppliers list must not gain this row. Client balance must not change because a partner was set.

UI:
- Order form: optional SearchSelect of active partners. Label Hamkor.
- Detail shows the name. Empty stays empty, not a dash that looks like a debt.
- Settings → Hamkorlar stays the catalog.

Tests e2e/api/order-partner.spec.ts id API-OPR:
- S1: create with a partner, detail shows the name, supplier count and client balance unchanged, ship still follows the normal stock path.
- S2: missing partner 404, inactive partner 422, clear partner_id back to null.
- S3: guest 401. Auditor cannot set it if order create is already manager/agent only. Stock quantity unchanged by the partner field itself.

Check: typecheck both. API-OPR 9/9 on :4101. Browser opens the form and does not save on the seed DB.
```

---

# W2 — Offline order sync

```
Task: add docs/TASKS.md line "W2 Internet yo'q buyurtma" and mark [~].

The phone will queue orders. This phase is the server contract and a small office mark. Do not build the phone here.

Contract:
- orders.client_request_id TEXT NULL. Unique when not null.
- POST /orders accepts client_request_id (uuid string, 8..64 chars). If that id already exists, return the existing order with 200 and write nothing: no second row, no second reserve, no balance change.
- The phone may omit prices. Server resolvePrices already uses the client price list. Ignore any price the client sends. Keep that rule.
- Create still inserts status new. Stock is reserved on confirm, not on create. Credit is checked on create with the existing rule.
- If create fails (credit, bad product, bad warehouse), return the existing 4xx and do not keep a half row. The phone will keep its local copy and show the error.
- GET /field/catalog for the signed-in agent (and manager). One payload, no writes:
  - clients assigned to this agent (manager: the clients they may already list)
  - active products: id, sku, name, unit, factor, base price
  - price list rows the returned clients point at
  - active bonus rules (the match inputs only)
  - active units with factor
  - available stock (quantity - reserved) per active warehouse for those products
  - server time
  Do not return other agents' clients to an agent.
- GET /orders?client_request_id=1 (or a boolean from_phone) lists phone orders for the office. Agent sees only their own.

UI (office, web):
- Orders list: a chip "Telefondan" that filters client_request_id IS NOT NULL.
- Order detail: a short line "Telefondan kelgan" when the id is set. No second order page.
- Do not add a queue editor. Conflicts stay on the phone until a later POST succeeds.

Tests e2e/api/offline-orders.spec.ts id API-OFF:
- S1: two POSTs with the same client_request_id create one order. Totals and stock match a single create. The price is the price-list price, not the price in the body.
- S2: credit over the limit is 422 and no row remains. A second POST with the same id after the client pays can create once. Agent catalog does not include another agent's client.
- S3: guest 401. Missing product 422. Stock quantity and client balance unchanged by the duplicate POST.

Check: typecheck both. API-OFF 9/9 on :4101. Browser on :3001 opens Buyurtmalar, turns on Telefondan, and does not create an order.

After this phase the mobile prompt may start its offline phase. Tell the user that in Next.
```

---

## Done when

W1a, W1b, W1c and W2 are `[x]`. Each has a green spec at `E2E_REPEAT=3`. The four invariants still hold. The landing page was not edited.

Then stop. The phone work is the other file.
