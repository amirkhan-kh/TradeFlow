import { expect, test } from "../fixtures";

async function shippedDebt(api: { post: (path: string, init: { data: unknown }) => Promise<import("@playwright/test").APIResponse> }, make: {
  scene: (qty?: number, price?: number) => Promise<{ warehouse: { id: number }; product: { id: number }; client: { id: number } }>;
  order: (clientId: number, warehouseId: number, items: { product_id: number; quantity: number }[]) => Promise<{ id: number; total: number }>;
}) {
  const { warehouse, product, client } = await make.scene(4, 10000);
  const order = await make.order(client.id, warehouse.id, [{ product_id: product.id, quantity: 1 }]);
  expect((await api.post(`orders/${order.id}/status`, { data: { status: "confirmed" } })).status()).toBe(200);
  expect((await api.post(`orders/${order.id}/status`, { data: { status: "shipped" } })).status()).toBe(200);
  return { clientId: client.id, total: Number(order.total) };
}

test.describe("API · finance insight writes", () => {
  test("[API-FIN][S1] one collection pays the debt, the second click does not pay again", async ({ api, make }) => {
    const { clientId, total } = await shippedDebt(api, make);
    const body = { agent: "finance", type: "record_payment", client_id: clientId, amount: total, method: "cash" };
    const first = await make.json<{ payment: { id: number; amount: number }; href: string }>(await api.post("insights/actions", { data: body }));
    expect(first.href).toBe("/dashboard/finance");
    expect(Number(first.payment.amount)).toBe(total);

    const second = await make.json<{ payment: { id: number; amount: number } }>(await api.post("insights/actions", { data: body }));
    expect(second.payment.id).toBe(first.payment.id);

    const client = await make.json<{ balance: number }>(await api.get(`clients/${clientId}`));
    expect(Number(client.balance)).toBe(0);
  });

  test("[API-FIN][S2] a partial collection stays partial, and a client with no debt is refused", async ({ api, make }) => {
    const { clientId, total } = await shippedDebt(api, make);
    const partial = Math.round(total / 2);
    const first = await make.json<{ payment: { id: number; amount: number } }>(
      await api.post("insights/actions", { data: { agent: "finance", type: "record_payment", client_id: clientId, amount: partial } }),
    );
    expect(Number(first.payment.amount)).toBe(partial);
    const again = await make.json<{ payment: { id: number } }>(
      await api.post("insights/actions", { data: { agent: "finance", type: "record_payment", client_id: clientId, amount: total } }),
    );
    expect(again.payment.id).toBe(first.payment.id);
    const mid = await make.json<{ balance: number }>(await api.get(`clients/${clientId}`));
    expect(Number(mid.balance)).toBe(total - partial);

    const clear = await make.client();
    const empty = await api.post("insights/actions", { data: { agent: "finance", type: "record_payment", client_id: clear.id, amount: 1000 } });
    expect(empty.status()).toBe(409);
    expect((await empty.json()).error).toMatch(/Qarz yo'q/);
  });

  test("[API-FIN][S3] the wrong role, a missing client and a bad body write nothing", async ({ api, apiAs, make }) => {
    const { clientId, total } = await shippedDebt(api, make);
    const before = await make.json<{ balance: number }>(await api.get(`clients/${clientId}`));
    const auditor = await apiAs("auditor1");
    expect((await auditor.post("insights/actions", { data: { agent: "finance", type: "record_payment", client_id: clientId, amount: total } })).status()).toBe(403);
    expect((await api.post("insights/actions", { data: { agent: "finance", type: "record_payment", client_id: 99999999, amount: 1000 } })).status()).toBe(404);
    expect((await api.post("insights/actions", { data: { agent: "finance", type: "record_payment", client_id: clientId } })).status()).toBe(422);
    const after = await make.json<{ balance: number }>(await api.get(`clients/${clientId}`));
    expect(Number(after.balance)).toBe(Number(before.balance));
  });
});
