import { expect, test } from "../fixtures";

test.describe("API · return and exchange stock", () => {
  test("[API-RET][S1] shelf return confirm holds stock; ship puts it back and credits the client", async ({ api, make }) => {
    const { warehouse, product, client } = await make.scene(8, 10000);
    const reason = await make.json<{ id: number }>(
      await api.post("catalogs/return-reasons", { data: { name: `E2E javon ${make.uid}` } }),
    );
    const back = await make.json<{ id: number; number: string; total: number }>(
      await api.post("orders", {
        data: {
          type: "shelf_return",
          client_id: client.id,
          warehouse_id: warehouse.id,
          return_reason_id: reason.id,
          items: [{ product_id: product.id, quantity: 2 }],
        },
      }),
    );
    expect(back.total).toBe(-20000);

    expect((await api.post(`orders/${back.id}/status`, { data: { status: "confirmed" } })).status()).toBe(200);
    expect(await make.stock(warehouse.id, product)).toMatchObject({ quantity: 8, reserved: 0 });
    expect((await make.clientRow(client.id)).balance).toBe(0);

    expect((await api.post(`orders/${back.id}/status`, { data: { status: "shipped" } })).status()).toBe(200);
    expect(await make.stock(warehouse.id, product)).toMatchObject({ quantity: 10, reserved: 0 });
    expect((await make.clientRow(client.id)).balance).toBe(-20000);
    const shipped = await make.json<{ status: string; delivery_status: string | null }>(await api.get(`orders/${back.id}`));
    expect(shipped).toMatchObject({ status: "shipped", delivery_status: null });

    const moves = await make.json<{ items: { reference: string | null; quantity: number; product_id: number }[] }>(
      await api.get(`stock/movements?warehouse_id=${warehouse.id}&status=in&limit=20`),
    );
    expect(moves.items.find((row) => row.reference === back.number)).toMatchObject({ quantity: 2, product_id: product.id });

    expect((await api.post(`orders/${back.id}/status`, { data: { status: "shipped" } })).status()).toBe(409);
    expect((await api.post(`orders/${back.id}/status`, { data: { status: "delivered" } })).status()).toBe(200);
    expect(await make.stock(warehouse.id, product)).toMatchObject({ quantity: 10, reserved: 0 });
    expect((await make.clientRow(client.id)).balance).toBe(-20000);
  });

  test("[API-RET][S2] exchange reserves only the replacement; cancel releases it; ship moves both sides", async ({ api, make }) => {
    const { warehouse, product, client } = await make.scene(10, 10000);
    const replacement = await make.product({ price: 4000 });
    await make.stockIn(warehouse.id, replacement.id, 5);
    const reason = await make.json<{ id: number }>(
      await api.post("catalogs/return-reasons", { data: { name: `E2E almash ${make.uid}` } }),
    );
    const body = (returnQty: number, replaceQty: number) => ({
      type: "exchange" as const,
      client_id: client.id,
      warehouse_id: warehouse.id,
      return_reason_id: reason.id,
      items: [
        { product_id: product.id, quantity: returnQty, line_kind: "return" as const },
        { product_id: replacement.id, quantity: replaceQty, line_kind: "replace" as const },
      ],
    });

    const first = await make.json<{ id: number }>(await api.post("orders", { data: body(1, 2) }));
    expect((await api.post(`orders/${first.id}/status`, { data: { status: "confirmed" } })).status()).toBe(200);
    expect(await make.stock(warehouse.id, product)).toMatchObject({ quantity: 10, reserved: 0 });
    expect(await make.stock(warehouse.id, replacement)).toMatchObject({ quantity: 5, reserved: 2 });
    expect((await api.post(`orders/${first.id}/status`, { data: { status: "cancelled" } })).status()).toBe(200);
    expect(await make.stock(warehouse.id, replacement)).toMatchObject({ quantity: 5, reserved: 0 });

    const second = await make.json<{ id: number; total: number }>(await api.post("orders", { data: body(2, 3) }));
    expect(second.total).toBe(-8000);
    expect((await api.post(`orders/${second.id}/status`, { data: { status: "confirmed" } })).status()).toBe(200);
    expect((await api.post(`orders/${second.id}/status`, { data: { status: "shipped" } })).status()).toBe(200);
    expect(await make.stock(warehouse.id, product)).toMatchObject({ quantity: 12, reserved: 0 });
    expect(await make.stock(warehouse.id, replacement)).toMatchObject({ quantity: 2, reserved: 0 });
    expect((await make.clientRow(client.id)).balance).toBe(-8000);
    expect((await make.json<{ delivery_status: string }>(await api.get(`orders/${second.id}`))).delivery_status).toBe("pending");
  });

  test("[API-RET][S3] too little stock blocks the exchange; a shipped return cannot be restocked again", async ({ api, make }) => {
    const { warehouse, product, client } = await make.scene(8, 10000);
    const reason = await make.json<{ id: number }>(
      await api.post("catalogs/return-reasons", { data: { name: `E2E to'siq ${make.uid}` } }),
    );
    const blocked = await make.json<{ id: number }>(
      await api.post("orders", {
        data: {
          type: "exchange",
          client_id: client.id,
          warehouse_id: warehouse.id,
          return_reason_id: reason.id,
          items: [
            { product_id: product.id, quantity: 1, line_kind: "return" },
            { product_id: product.id, quantity: 100, line_kind: "replace" },
          ],
        },
      }),
    );
    expect((await api.post(`orders/${blocked.id}/status`, { data: { status: "confirmed" } })).status()).toBe(409);
    expect(await make.stock(warehouse.id, product)).toMatchObject({ quantity: 8, reserved: 0 });
    expect((await make.json<{ status: string }>(await api.get(`orders/${blocked.id}`))).status).toBe("new");

    const back = await make.json<{ id: number }>(
      await api.post("orders", {
        data: {
          type: "shelf_return",
          client_id: client.id,
          warehouse_id: warehouse.id,
          return_reason_id: reason.id,
          items: [{ product_id: product.id, quantity: 2 }],
        },
      }),
    );
    expect((await api.post(`orders/${back.id}/status`, { data: { status: "confirmed" } })).status()).toBe(200);
    expect((await api.post(`orders/${back.id}/status`, { data: { status: "shipped" } })).status()).toBe(200);
    expect((await api.post(`orders/${back.id}/status`, { data: { status: "returned" } })).status()).toBe(409);
    expect(await make.stock(warehouse.id, product)).toMatchObject({ quantity: 10, reserved: 0 });
    expect((await make.clientRow(client.id)).balance).toBe(-20000);
  });
});
