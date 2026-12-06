import { expect, test } from "../fixtures";

async function unitByName(api: { get: (path: string) => Promise<import("@playwright/test").APIResponse> }, make: { json: <T>(res: import("@playwright/test").APIResponse) => Promise<T> }, name: string) {
  const list = await make.json<{ items: { id: number; name: string; factor: number }[] }>(await api.get(`catalogs/units?q=${encodeURIComponent(name)}&limit=50`));
  const row = list.items.find((item) => item.name === name);
  expect(row, name).toBeTruthy();
  return row!;
}

test.describe("API · unit factor", () => {
  test("[API-UFC][S1] 2 quti is stored and reserved as 24 base pieces", async ({ api, make }) => {
    const quti = await unitByName(api, make, "quti");
    expect((await api.patch(`catalogs/units/${quti.id}`, { data: { factor: 12 } })).status()).toBe(200);
    const { warehouse, product, client } = await make.scene(30, 10000);
    const order = await make.json<{ id: number; total: number }>(
      await api.post("orders", {
        data: { client_id: client.id, warehouse_id: warehouse.id, items: [{ product_id: product.id, quantity: 2, unit_name: "quti" }] },
      }),
    );
    const full = await make.json<{ items: { quantity: number; entered_qty: number; unit_name: string; price: number }[] }>(await api.get(`orders/${order.id}`));
    expect(full.items).toHaveLength(1);
    expect(Number(full.items[0].entered_qty)).toBe(2);
    expect(full.items[0].unit_name).toBe("quti");
    expect(Number(full.items[0].quantity)).toBe(24);
    expect(Number(order.total)).toBe(240000);

    expect((await make.status(order.id, "confirmed")).status()).toBe(200);
    const stock = await make.stock(warehouse.id, product);
    expect(stock.quantity).toBe(30);
    expect(stock.reserved).toBe(24);
    expect(stock.quantity).not.toBe(2);
    expect(stock.reserved).not.toBe(2);
  });

  test("[API-UFC][S2] a bad factor, an unknown unit and a later factor change do not rewrite the line", async ({ api, make }) => {
    const quti = await unitByName(api, make, "quti");
    const dona = await unitByName(api, make, "dona");
    expect((await api.patch(`catalogs/units/${quti.id}`, { data: { factor: 0 } })).status()).toBe(422);
    expect((await api.patch(`catalogs/units/${quti.id}`, { data: { factor: 12 } })).status()).toBe(200);
    expect((await api.patch(`catalogs/units/${dona.id}`, { data: { factor: 2 } })).status()).toBe(422);
    const donaAfter = await unitByName(api, make, "dona");
    expect(Number(donaAfter.factor)).toBe(1);

    const { warehouse, product, client } = await make.scene(40, 10000);
    const before = await make.stock(warehouse.id, product);
    const missing = await api.post("orders", {
      data: { client_id: client.id, warehouse_id: warehouse.id, items: [{ product_id: product.id, quantity: 2, unit_name: `yoq-${make.tag()}` }] },
    });
    expect(missing.status()).toBe(422);
    expect(await make.stock(warehouse.id, product)).toEqual(before);

    const order = await make.json<{ id: number }>(
      await api.post("orders", {
        data: { client_id: client.id, warehouse_id: warehouse.id, items: [{ product_id: product.id, quantity: 2, unit_name: "quti" }] },
      }),
    );
    expect((await api.patch(`catalogs/units/${quti.id}`, { data: { factor: 6 } })).status()).toBe(200);
    const full = await make.json<{ items: { quantity: number; entered_qty: number }[] }>(await api.get(`orders/${order.id}`));
    expect(Number(full.items[0].quantity)).toBe(24);
    expect(Number(full.items[0].entered_qty)).toBe(2);
    expect((await make.stock(warehouse.id, product)).quantity).toBe(before.quantity);
  });

  test("[API-UFC][S3] a guest and an auditor cannot change the factor or the stock", async ({ api, apiAs, make }) => {
    const { warehouse, product } = await make.scene(8, 10000);
    const stock = await make.stock(warehouse.id, product);
    const quti = await unitByName(api, make, "quti");
    const before = Number((await unitByName(api, make, "quti")).factor);

    const auditor = await apiAs("auditor1");
    expect((await auditor.patch(`catalogs/units/${quti.id}`, { data: { factor: 3 } })).status()).toBe(403);
    const guest = await apiAs(null);
    expect((await guest.get("catalogs/units")).status()).toBe(401);
    expect((await guest.post("catalogs/units", { data: { name: `E2E ${make.tag()}`, factor: 4 } })).status()).toBe(401);
    expect(Number((await unitByName(api, make, "quti")).factor)).toBe(before);
    expect(await make.stock(warehouse.id, product)).toEqual(stock);
  });
});
