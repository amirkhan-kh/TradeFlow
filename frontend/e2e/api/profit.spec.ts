import { expect, test } from "../fixtures";

function utcDay(shift = 0) {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + shift);
  return date.toISOString().slice(0, 10);
}

interface Pnl {
  sales: number;
  cogs: number;
  expenses: number;
  profit: number;
  cash_in: number;
  cash_out: number;
  cash: { kind: string; label: string; amount_in: number; amount_out: number }[];
}

test.describe("API · expenses and rough P&L", () => {
  test("[API-PNL][S1] a shipped sale and an expense set profit; cash lists the payment and the supplier payment", async ({ api, make }) => {
    const day = utcDay();
    const before = await make.json<Pnl>(await api.get(`expenses/pnl?from=${day}&to=${day}`));
    const { warehouse, product, client } = await make.scene(8, 10000);
    const order = await make.order(client.id, warehouse.id, [{ product_id: product.id, quantity: 2 }]);
    expect(order.total).toBe(20000);
    expect((await api.post(`orders/${order.id}/status`, { data: { status: "confirmed" } })).status()).toBe(200);
    expect((await api.post(`orders/${order.id}/status`, { data: { status: "shipped" } })).status()).toBe(200);

    expect((await api.post("expenses", { data: { spent_on: day, category: "rent", amount: 3000, note: "ijara" } })).status()).toBe(201);
    expect((await api.post("payments", { data: { client_id: client.id, amount: 5000, method: "cash" } })).status()).toBe(201);
    const supplier = await make.json<{ id: number; name: string }>(await api.post("suppliers", { data: { name: `E2E pnl ${make.tag()}` } }));
    expect((await api.post(`suppliers/${supplier.id}/payments`, { data: { amount: 2000, method: "transfer" } })).status()).toBe(201);

    const after = await make.json<Pnl>(await api.get(`expenses/pnl?from=${day}&to=${day}`));
    expect(after.sales - before.sales).toBe(20000);
    expect(after.cogs - before.cogs).toBe(14000);
    expect(after.expenses - before.expenses).toBe(3000);
    expect(after.profit - before.profit).toBe(3000);
    expect(after.cash.find((row) => row.kind === "payment" && row.label === client.name)).toMatchObject({ amount_in: 5000 });
    expect(after.cash.find((row) => row.kind === "supplier_payment" && row.label === supplier.name)).toMatchObject({ amount_out: 2000 });
    expect(after.cash.find((row) => row.kind === "expense" && row.label === "rent")).toMatchObject({ amount_out: 3000 });
  });

  test("[API-PNL][S2] a shelf return reverses sales and cost; an expense outside the period stays out", async ({ api, make }) => {
    const day = utcDay();
    const before = await make.json<Pnl>(await api.get(`expenses/pnl?from=${day}&to=${day}`));
    const { warehouse, product, client } = await make.scene(6, 10000);
    const reason = await make.json<{ id: number }>(await api.post("catalogs/return-reasons", { data: { name: `E2E pnl ${make.tag()}` } }));
    const back = await make.json<{ id: number; total: number }>(
      await api.post("orders", {
        data: {
          type: "shelf_return",
          client_id: client.id,
          warehouse_id: warehouse.id,
          return_reason_id: reason.id,
          items: [{ product_id: product.id, quantity: 1 }],
        },
      }),
    );
    expect(back.total).toBe(-10000);
    expect((await api.post(`orders/${back.id}/status`, { data: { status: "confirmed" } })).status()).toBe(200);
    expect((await api.post(`orders/${back.id}/status`, { data: { status: "shipped" } })).status()).toBe(200);
    expect((await api.post("expenses", { data: { spent_on: day, category: "salary", amount: 1000 } })).status()).toBe(201);
    expect((await api.post("expenses", { data: { spent_on: utcDay(-1), category: "other", amount: 9000 } })).status()).toBe(201);

    const after = await make.json<Pnl>(await api.get(`expenses/pnl?from=${day}&to=${day}`));
    expect(after.sales - before.sales).toBe(-10000);
    expect(after.cogs - before.cogs).toBe(-7000);
    expect(after.expenses - before.expenses).toBe(1000);
    expect(after.profit - before.profit).toBe(-4000);
  });

  test("[API-PNL][S3] a dated expense is the whole profit; delete clears it; bad writes do not land", async ({ api, apiAs, make }) => {
    const n = Date.now();
    const day = `2098-${String((n % 12) + 1).padStart(2, "0")}-${String((Math.floor(n / 12) % 28) + 1).padStart(2, "0")}`;
    const created = await make.json<{ id: number }>(
      await api.post("expenses", { data: { spent_on: day, category: "transport", amount: 4000 } }),
    );
    const open = await make.json<Pnl>(await api.get(`expenses/pnl?from=${day}&to=${day}`));
    expect(open).toMatchObject({ sales: 0, cogs: 0, expenses: 4000, profit: -4000, cash_in: 0, cash_out: 4000, cash_net: -4000 });

    expect((await api.delete(`expenses/${created.id}`)).status()).toBe(204);
    const cleared = await make.json<Pnl>(await api.get(`expenses/pnl?from=${day}&to=${day}`));
    expect(cleared).toMatchObject({ expenses: 0, profit: 0, cash_out: 0, cash_net: 0 });

    const courier = await apiAs("courier1");
    expect((await courier.post("expenses", { data: { spent_on: day, category: "other", amount: 1000 } })).status()).toBe(403);
    expect((await api.post("expenses", { data: { spent_on: day, category: "other", amount: 0 } })).status()).toBe(422);
    expect((await api.post("expenses", { data: { spent_on: day, category: "nope", amount: 1000 } })).status()).toBe(422);
    expect((await api.get("expenses/pnl")).status()).toBe(422);
    expect((await api.get("expenses/pnl?from=2099-06-20&to=2099-06-01")).status()).toBe(422);
    expect((await api.delete("expenses/999999999")).status()).toBe(404);
  });
});
