# Handoff prompt — Telefon ilovasini web bilan 100% ga

Paste this file as the **first message** of a new agent session in the mobile repo  
`/Users/amirxon/Desktop/SeriusSoft/tradeflow-mobile`.

Web contract lives in `/Users/amirxon/Desktop/SeriusSoft/tradeflow`.  
Read `docs/handoffs/ready-100-web-prompt.md` there before any API guess.  
If web phase `W2` is not `[x]` in web `docs/TASKS.md`, do not start mobile phase `M5`. Build `M1`–`M4` only.

Date of this prompt: 2026-12-05.

---

## What 100% means on the phone

The phone is done when a field user can do the same daily jobs the web already allows for their role, including an order saved with no network.

Already on the phone. Do not rebuild these.

- Login, 5 languages, role tabs, More.
- Orders: sale, shelf return, exchange. Clients, payments on a client, payment links.
- Visits, check-in, photo, GPS ping, trips, deliveries.
- Stock, warehouse docs, suppliers, expenses, audits.
- Reports: debts and sales for the current month.
- Insights buttons: `plan_visit`, `record_payment`, `transfer_stock`, `restock_failed`, `create_audit`.
- Assistant chat.

Still missing. This file is only these.

1. Agent and courier see their own tasks and can mark one done.
2. Agent and courier see their own cash balance. They cannot post cash.
3. Agent sees the goods in their bag. They cannot give or take back stock.
4. Manager sees RFM. Agent does not.
5. The order form shows the price the server will charge (client price list), the bonus the rule will give, the unit factor, and the partner name.
6. With no network, the agent still writes an order into a local queue. One uuid. Retry does not duplicate. Server price wins. Conflicts stay on the phone with the server message.

Not part of this 100%.

- Staff admin, integrations, company settings, the pivot builder, the landing page.
- Play Store, marking codes, salary from KPI.
- A second backend. Mobile `backend/` is a local copy. Do not deploy it over production.
- Prod writes on `https://api.13-140-202-159.sslip.io`. Read-only smoke only if the user asks. New writes go to the local API.

---

## Session rules

1. Read this repo's `AGENTS.md`, `CLAUDE.md`, `docs/MOBILE-UI.md`, `docs/TASKS.md`. One session = one phase. Mark one `M9.*` line `[~]` then `[x]` or `[!]`.
2. API shape comes from the web repo. If a field is not in the web prompt's phase, do not invent it. If the web phase is not done, stop that mobile phase and say so.
3. Local API for the emulator: `http://10.0.2.2:4000/api/v1` when the web stack is on `:4000`. Do not point Maestro or a write test at Contabo or at the web e2e DB by accident.
4. Role map stays in `src/shared/lib/roles.ts`. Agent does not see finance, the cash book, or another agent's bag. Courier does not see the client book. Auditor does not see revenue.
5. UI: existing `ScrollScreen`, `Card`, `Sheet`, `Field`, `Button`, `Empty` / `ErrorState` / `Loading`. Uzbek keys in `src/shared/i18n/messages/`. No new navigation library. No new state library.
6. Strings the user sees go through `t()`. Status through `status.ts`.
7. No git commit, push, EAS build, or `npm install` unless the user prompt says so.
8. Check: `npm run typecheck`. On a device or the `Pixel_7` emulator, walk the phase once as the role that uses it. Do not save a bonus, unit, partner, task, balance or allocation on a shared seed if the user forbade it. Creating the row the phase is proving, on the local DB, is the check.
9. Report: `Did` / `Files` / `Check` / `Next`.

## UI bar

- One job per screen. Title is the Uzbek name from the web (`Jamoa vazifalari`, `Xodim balansi`, `Agent taqsimoti`, `RFM hisoboti`).
- Primary button has a text label. The thumb can reach it. Disabled while the request is in flight.
- Offline banner is one line at the top of the order form and the outbox: `Internet yo'q. Buyurtma shu telefonda turadi.`
- After sync: success leaves the outbox. A 4xx stays in the outbox with the server text. A network failure stays without changing the text to a success.
- Do not restyle tabs, login, or the welcome screen.

## Order of work

`M1` → `M2` → `M3` → `M4` can run as soon as the web routes answer.  
`M5` waits for web `W2` `[x]`. The price, bonus, unit and partner bits inside `M5` wait for web `W1a`, `W1b`, `W1c` if those responses are not in the API yet. Ship the offline queue first inside `M5`, then the three displays in the same phase only when the API already returns them.

---

# M1 — Own tasks

```
Web: GET /team-tasks and PATCH /team-tasks/:id/status.
Agent and courier only see their rows. They may set open or done. They cannot cancel. Another person's id is 404.

Phone:
- More item Vazifalar for agent, courier, manager.
- List: title, due date, status. Pull to refresh. Empty: "Vazifa yo'q".
- Agent or courier: one button Bajarildi on an open task. It calls the status route. Error text from the server stays on the row.
- Manager may open the list. Creating a task stays on the web. Do not build the admin form.

Check: typecheck. As agent1, the list loads. If it is empty, that is a pass. Do not invent a task on the prod server.
```

---

# M2 — Own cash balance

```
Web: GET /employee-balances and GET /employee-balances/ledger?user_id=.
Agent and courier are forced to their own id. POST is manager only.

Phone:
- More item Xodim balansi for agent, courier, manager.
- Show the number and the list (Pul berish / Pul qabul qilish, date, amount).
- No amount field. No save button. A missing POST is correct.
- Empty: "Yozuv topilmadi".

Check: typecheck. The screen has no control that calls POST.
```

---

# M3 — Own bag

```
Web: GET /agent-allocations and GET /agent-allocations/ledger?user_id=.
An agent is forced to their own id. give and takeback are manager POSTs and move warehouse stock.

Phone:
- More item Taqsimot for agent and manager.
- Agent sees products and quantities in the bag, then the ledger. No give button. No takeback button.
- Manager on the phone is read-only too. Giving stock stays on the web, because a mis-tap moves the warehouse.
- Empty: "Yozuv topilmadi".

Check: typecheck. Search the screen for POST /agent-allocations. There must be none.
```

---

# M4 — RFM for the manager

```
Web: GET /reports/rfm?from&to&q&page&limit.
Read only. Dates are required. A reversed range is 422.

Phone:
- Reports screen grows a third block, or a segment control: Qarz | Sotuv | RFM.
- Manager and admin only. Hide RFM from agent, courier, auditor.
- Default from = first day of this month, to = today. Changing a date reloads.
- Row: client name, recency days, frequency, monetary, segment word (Sodiq, Yangi, Oddiy, Xavfda, Uxlayotgan). The API returns the English code. Map it on the phone. Do not expect the API to return the Uzbek word.
- Empty window: "Yozuv topilmadi". Do not crash on 422; show the message.

Check: typecheck. Open as manager. A future range shows empty and does not POST.
```

---

# M5 — Offline order

```
Wait until web docs/TASKS.md W2 is [x]. Use that contract. Do not add a column the web prompt did not add.

Local queue:
- One table on the device (expo-sqlite if it is already a dependency; if it is not, stop and ask `Need permit: expo-sqlite` — do not add it quietly, and do not store the queue only in memory).
- Row: uuid, body json, state (pending | error), error text, created_at.
- The uuid is client_request_id. It is created once on first save and never replaced on retry.

Write path:
- Order form loads GET /field/catalog when online and stores that payload with its server time.
- If the catalog is missing and the network is down, the form says the catalog is not on the phone yet. It does not pretend prices.
- Save while offline writes the queue. Banner: "Internet yo'q. Buyurtma shu telefonda turadi."
- Save while online still POSTs /orders with the same uuid. On success, do not also keep a queue row.
- Outbox screen: pending count on the orders tab. Each row retries or deletes. Delete is local only.
- Retry sends the same uuid. HTTP 200 with the existing order clears the row. 4xx keeps the row and shows error. Network failure keeps the row and does not mark it sent.
- The body sent to the server has client_id, warehouse_id, items (product_id, quantity in the unit the web W1b contract expects), discount, note, partner_id if set, client_request_id. Do not send a price. The server price is the real price.

Display, only if that web phase is [x]:
- W1a: under a line, show the bonus the cached rules would give. Label it taxmin until the server order returns.
- W1b: quantity plus unit. Helper shows base count from factor. dona stays 1.
- W1c: optional partner from the catalog. Omit the field if the catalog has no partners.

Sync:
- When the app becomes reachable, send pending rows oldest first, one at a time.
- Do not send two rows in parallel.
- Do not confirm or ship from the queue. The synced order stays new, same as a normal create.

Check: typecheck. Airplane mode on the emulator: save one order, see it in the outbox, turn the network on, see one server order, see the outbox empty. Repeat the retry button and confirm the server still has one order. A credit 422 stays in the outbox with the Uzbek error. No second row in the database.
```

---

## Done when

M1–M5 are `[x]`. Agent can list tasks, cash and bag without a write button. Manager can open RFM. One offline order becomes one server order.

Then stop. Do not port settings, staff admin, or the pivot builder.
