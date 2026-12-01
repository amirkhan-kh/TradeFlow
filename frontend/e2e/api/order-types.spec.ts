import { expect, test } from "../fixtures";

test.describe("API · order types", () => {
  test("[API-ORDT][S1] shelf return and exchange store reason, lines and totals", async ({ api, make }) => {
    const { warehouse, product, client } = await make.scene(10, 10000);
    const replacement = await make.product({ price: 4000 });
    const reason = await make.json<{ id: number; name: string }>(
      await api.post("catalogs/return-reasons", { data: { name: `E2E qaytarish ${make.uid}` } }),
    );

    const back = await make.json<{ id: number; number: string; type: string; status: string; total: number; return_reason_id: number }>(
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
    expect(back).toMatchObject({ type: "shelf_return", status: "new", total: -20000, return_reason_id: reason.id });
    const loaded = await make.json<{ return_reason_name: string; items: { line_kind: string; quantity: number }[] }>(
      await api.get(`orders/${back.id}`),
    );
    expect(loaded.return_reason_name).toBe(reason.name);
    expect(loaded.items).toEqual([expect.objectContaining({ line_kind: "return", quantity: 2 })]);

    const exchange = await make.json<{ id: number; type: string; total: number; subtotal: number }>(
      await api.post("orders", {
        data: {
          type: "exchange",
          client_id: client.id,
          warehouse_id: warehouse.id,
          return_reason_id: reason.id,
          items: [
            { product_id: product.id, quantity: 1, line_kind: "return" },
            { product_id: replacement.id, quantity: 3, line_kind: "replace" },
          ],
        },
      }),
    );
    expect(exchange).toMatchObject({ type: "exchange", subtotal: 2000, total: 2000 });

    const sale = await make.order(client.id, warehouse.id, [{ product_id: product.id, quantity: 1 }]);
    const saleRow = await make.json<{ type: string; return_reason_id: number | null; items: { line_kind: string }[] }>(
      await api.get(`orders/${sale.id}`),
    );
    expect(saleRow.type).toBe("sale");
    expect(saleRow.return_reason_id).toBeNull();
    expect(saleRow.items[0].line_kind).toBe("sale");

    const listed = await make.json<{ items: { id: number }[] }>(
      await api.get(`orders?type=shelf_return&q=${encodeURIComponent(back.number)}`),
    );
    expect(listed.items.map((row) => row.id)).toEqual([back.id]);
  });

  test("[API-ORDT][S2] exchange merges one product per side; inactive reason is rejected", async ({ api, make }) => {
    const { warehouse, product, client } = await make.scene(10, 10000);
    const reason = await make.json<{ id: number }>(
      await api.post("catalogs/return-reasons", { data: { name: `E2E sabab ${make.uid}` } }),
    );
    const created = await make.json<{ id: number; total: number }>(
      await api.post("orders", {
        data: {
          type: "exchange",
          client_id: client.id,
          warehouse_id: warehouse.id,
          return_reason_id: reason.id,
          discount_pct: 10,
          items: [
            { product_id: product.id, quantity: 1, line_kind: "return" },
            { product_id: product.id, quantity: 2, line_kind: "return" },
            { product_id: product.id, quantity: 4, line_kind: "replace" },
          ],
        },
      }),
    );
    expect(created.total).toBe(6000);
    const exchange = await make.json<{ items: { line_kind: string; quantity: number }[] }>(await api.get(`orders/${created.id}`));
    expect(exchange.items).toEqual([
      expect.objectContaining({ line_kind: "return", quantity: 3 }),
      expect.objectContaining({ line_kind: "replace", quantity: 4 }),
    ]);

    const off = await make.json<{ id: number }>(
      await api.post("catalogs/return-reasons", { data: { name: `E2E o'chiq ${make.uid}`, active: false } }),
    );
    expect((await api.post("orders", {
      data: {
        type: "shelf_return",
        client_id: client.id,
        warehouse_id: warehouse.id,
        return_reason_id: off.id,
        items: [{ product_id: product.id, quantity: 1 }],
      },
    })).status()).toBe(422);
    expect((await api.get("orders?type=nope")).status()).toBe(422);
  });

  test("[API-ORDT][S3] bad combinations are 422; confirming a return does not touch stock", async ({ api, make }) => {
    const { warehouse, product, client } = await make.scene(8, 10000);
    const reason = await make.json<{ id: number }>(
      await api.post("catalogs/return-reasons", { data: { name: `E2E rad ${make.uid}` } }),
    );
    const base = { client_id: client.id, warehouse_id: warehouse.id, items: [{ product_id: product.id, quantity: 1 }] };
    expect((await api.post("orders", { data: { ...base, type: "shelf_return" } })).status()).toBe(422);
    expect((await api.post("orders", { data: { ...base, return_reason_id: reason.id } })).status()).toBe(422);
    expect((await api.post("orders", {
      data: {
        type: "exchange",
        client_id: client.id,
        warehouse_id: warehouse.id,
        return_reason_id: reason.id,
        items: [{ product_id: product.id, quantity: 1, line_kind: "return" }],
      },
    })).status()).toBe(422);

    const back = await make.json<{ id: number }>(await api.post("orders", {
      data: { ...base, type: "shelf_return", return_reason_id: reason.id },
    }));
    const before = await make.stock(warehouse.id, product);
    expect((await api.post(`orders/${back.id}/status`, { data: { status: "confirmed" } })).status()).toBe(200);
    expect(await make.stock(warehouse.id, product)).toEqual(before);
    expect((await make.json<{ status: string }>(await api.get(`orders/${back.id}`))).status).toBe("confirmed");

    const tight = await make.client({ credit_limit: 1000 });
    expect((await api.post("orders", {
      data: {
        type: "exchange",
        client_id: tight.id,
        warehouse_id: warehouse.id,
        return_reason_id: reason.id,
        items: [
          { product_id: product.id, quantity: 1, line_kind: "return" },
          { product_id: product.id, quantity: 2, line_kind: "replace" },
        ],
      },
    })).status()).toBe(409);
  });
});
