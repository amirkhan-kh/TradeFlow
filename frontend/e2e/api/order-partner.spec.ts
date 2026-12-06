import { expect, test } from "../fixtures";

function tin() {
  return `${Date.now()}`.slice(-8) + String(Math.floor(Math.random() * 10));
}

test.describe("API · partner on the order", () => {
  test("[API-OPR][S1] a partner is named on the order and ship still moves stock", async ({ api, make }) => {
    const name = `E2E hamkor ${make.tag()}`;
    const partner = await make.json<{ id: number; name: string }>(
      await api.post("partners", { data: { name, inn: tin(), active: true } }),
    );
    const suppliers = await make.json<{ total: number }>(await api.get("suppliers?limit=1"));
    const { warehouse, product, client } = await make.scene(12, 10000);
    const balance = Number((await make.clientRow(client.id)).balance);
    const order = await make.json<{ id: number }>(
      await api.post("orders", {
        data: { client_id: client.id, warehouse_id: warehouse.id, partner_id: partner.id, items: [{ product_id: product.id, quantity: 3 }] },
      }),
    );
    const detail = await make.json<{ partner_id: number; partner_name: string; total: number }>(await api.get(`orders/${order.id}`));
    expect(detail.partner_id).toBe(partner.id);
    expect(detail.partner_name).toBe(name);
    expect(Number((await make.json<{ total: number }>(await api.get("suppliers?limit=1"))).total)).toBe(Number(suppliers.total));
    expect(Number((await make.clientRow(client.id)).balance)).toBe(balance);

    expect((await make.status(order.id, "confirmed")).status()).toBe(200);
    expect(await make.stock(warehouse.id, product)).toMatchObject({ quantity: 12, reserved: 3 });
    expect((await make.status(order.id, "shipped")).status()).toBe(200);
    expect(await make.stock(warehouse.id, product)).toMatchObject({ quantity: 9, reserved: 0 });
    expect(Number((await make.clientRow(client.id)).balance)).toBe(balance + Number(detail.total));
    expect((await make.json<{ partner_name: string }>(await api.get(`orders/${order.id}`))).partner_name).toBe(name);
  });

  test("[API-OPR][S2] a missing partner, an inactive partner and a clear are refused or emptied", async ({ api, make }) => {
    const { warehouse, product, client } = await make.scene(6, 10000);
    const missing = await api.post("orders", {
      data: { client_id: client.id, warehouse_id: warehouse.id, partner_id: 99999999, items: [{ product_id: product.id, quantity: 1 }] },
    });
    expect(missing.status()).toBe(404);

    const name = `E2E hamkor ${make.tag()}`;
    const inn = tin();
    const partner = await make.json<{ id: number }>(await api.post("partners", { data: { name, inn, active: true } }));
    await make.json(await api.patch(`partners/${partner.id}`, { data: { name, inn, active: false } }));
    const inactive = await api.post("orders", {
      data: { client_id: client.id, warehouse_id: warehouse.id, partner_id: partner.id, items: [{ product_id: product.id, quantity: 1 }] },
    });
    expect(inactive.status()).toBe(422);

    const live = await make.json<{ id: number }>(await api.post("partners", { data: { name: `E2E hamkor ${make.tag()}`, inn: tin(), active: true } }));
    const order = await make.json<{ id: number; partner_id: number }>(
      await api.post("orders", {
        data: { client_id: client.id, warehouse_id: warehouse.id, partner_id: live.id, items: [{ product_id: product.id, quantity: 1 }] },
      }),
    );
    expect(order.partner_id).toBe(live.id);
    const cleared = await make.json<{ partner_id: number | null; partner_name: string | null }>(
      await api.patch(`orders/${order.id}`, { data: { partner_id: null } }),
    );
    expect(cleared.partner_id).toBeNull();
    expect(cleared.partner_name).toBeNull();
  });

  test("[API-OPR][S3] a guest and an auditor cannot set a partner, and stock stays", async ({ api, apiAs, make }) => {
    const { warehouse, product, client } = await make.scene(5, 10000);
    const stock = await make.stock(warehouse.id, product);
    const balance = Number((await make.clientRow(client.id)).balance);
    const order = await make.order(client.id, warehouse.id, [{ product_id: product.id, quantity: 1 }]);
    const partner = await make.json<{ id: number }>(
      await api.post("partners", { data: { name: `E2E hamkor ${make.tag()}`, inn: tin(), active: true } }),
    );

    const auditor = await apiAs("auditor1");
    expect((await auditor.post("orders", { data: { client_id: client.id, warehouse_id: warehouse.id, partner_id: partner.id, items: [{ product_id: product.id, quantity: 1 }] } })).status()).toBe(403);
    expect((await auditor.patch(`orders/${order.id}`, { data: { partner_id: partner.id } })).status()).toBe(403);
    const guest = await apiAs(null);
    expect((await guest.post("orders", { data: { client_id: client.id, warehouse_id: warehouse.id, items: [{ product_id: product.id, quantity: 1 }] } })).status()).toBe(401);
    expect((await guest.patch(`orders/${order.id}`, { data: { partner_id: null } })).status()).toBe(401);

    expect(await make.stock(warehouse.id, product)).toEqual(stock);
    expect(Number((await make.clientRow(client.id)).balance)).toBe(balance);
    expect((await make.json<{ partner_id: number | null }>(await api.get(`orders/${order.id}`))).partner_id).toBeNull();
  });
});
