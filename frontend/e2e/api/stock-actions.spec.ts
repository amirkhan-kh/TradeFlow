import { expect, test } from "../fixtures";

async function free(api: { get: (path: string) => Promise<import("@playwright/test").APIResponse> }, warehouseId: number, productId: number) {
  const res = await api.get(`stock?warehouse_id=${warehouseId}&limit=50`);
  const body = (await res.json()) as { items: { product_id: number; available: number }[] };
  return Number(body.items.find((row) => row.product_id === productId)?.available ?? 0);
}

test.describe("API · stock insight writes", () => {
  test("[API-STK][S1] a transfer moves free stock once", async ({ api, make }) => {
    const source = await make.warehouse();
    const dest = await make.warehouse();
    const product = await make.product();
    await make.stockIn(source.id, product.id, 8);
    await make.stockIn(dest.id, product.id, 1);
    const body = {
      agent: "stock",
      type: "transfer_stock",
      product_id: product.id,
      from_warehouse_id: source.id,
      to_warehouse_id: dest.id,
      quantity: 3,
    };
    const first = await make.json<{ movement: { id: number; quantity: number }; href: string }>(await api.post("insights/actions", { data: body }));
    expect(first.href).toBe("/dashboard/stock");
    expect(Number(first.movement.quantity)).toBe(3);
    expect(await free(api, source.id, product.id)).toBe(5);
    expect(await free(api, dest.id, product.id)).toBe(4);

    const second = await make.json<{ movement: { id: number } }>(await api.post("insights/actions", { data: { ...body, quantity: 3 } }));
    expect(second.movement.id).toBe(first.movement.id);
    expect(await free(api, source.id, product.id)).toBe(5);
    expect(await free(api, dest.id, product.id)).toBe(4);
  });

  test("[API-STK][S2] too much stock, the same warehouse and a closed warehouse are refused", async ({ api, make }) => {
    const source = await make.warehouse();
    const dest = await make.warehouse();
    const product = await make.product();
    await make.stockIn(source.id, product.id, 4);
    const over = await api.post("insights/actions", {
      data: { agent: "stock", type: "transfer_stock", product_id: product.id, from_warehouse_id: source.id, to_warehouse_id: dest.id, quantity: 9 },
    });
    expect(over.status()).toBe(409);
    expect(await free(api, source.id, product.id)).toBe(4);

    const same = await api.post("insights/actions", {
      data: { agent: "stock", type: "transfer_stock", product_id: product.id, from_warehouse_id: source.id, to_warehouse_id: source.id, quantity: 1 },
    });
    expect(same.status()).toBe(422);

    const closed = await make.warehouse();
    const row = await make.json<{ code: string; name: string; city: string; capacity: number }>(await api.get(`warehouses/${closed.id}`));
    expect((await api.put(`warehouses/${closed.id}`, { data: { code: row.code, name: row.name, city: row.city, capacity: row.capacity, active: false } })).status()).toBe(200);
    const blocked = await api.post("insights/actions", {
      data: { agent: "stock", type: "transfer_stock", product_id: product.id, from_warehouse_id: source.id, to_warehouse_id: closed.id, quantity: 1 },
    });
    expect(blocked.status()).toBe(422);
    expect(await free(api, source.id, product.id)).toBe(4);
  });

  test("[API-STK][S3] the wrong role, a missing product and a bad body write nothing", async ({ api, apiAs, make }) => {
    const source = await make.warehouse();
    const dest = await make.warehouse();
    const product = await make.product();
    await make.stockIn(source.id, product.id, 6);
    const auditor = await apiAs("auditor1");
    const body = { agent: "stock", type: "transfer_stock", product_id: product.id, from_warehouse_id: source.id, to_warehouse_id: dest.id, quantity: 2 };
    expect((await auditor.post("insights/actions", { data: body })).status()).toBe(403);
    expect((await api.post("insights/actions", { data: { ...body, product_id: 99999999 } })).status()).toBe(404);
    expect((await api.post("insights/actions", { data: { agent: "stock", type: "transfer_stock", product_id: product.id } })).status()).toBe(422);
    expect(await free(api, source.id, product.id)).toBe(6);
    expect(await free(api, dest.id, product.id)).toBe(0);
  });
});
