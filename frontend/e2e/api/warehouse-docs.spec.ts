import { expect, test } from "../fixtures";

test.describe("API · warehouse documents", () => {
  test("[API-WDOC][S1] confirm receipt increases stock", async ({ api, make }) => {
    const { warehouse, product } = await make.scene(5);
    const created = await api.post("warehouse-docs", {
      data: { type: "receipt", warehouse_id: warehouse.id, lines: [{ product_id: product.id, qty: 3 }] },
    });
    expect(created.status()).toBe(201);
    const doc = await created.json();
    expect(doc.status).toBe("draft");
    expect((await make.stock(warehouse.id, product)).quantity).toBe(5);

    const confirmed = await api.post(`warehouse-docs/${doc.id}/confirm`);
    expect(confirmed.status()).toBe(200);
    expect((await confirmed.json()).status).toBe("confirmed");
    expect((await make.stock(warehouse.id, product)).quantity).toBe(8);

    const moves = await make.json<{ items: { type: string; quantity: number; idempotency_key: string | null }[] }>(
      await api.get(`stock/movements?warehouse_id=${warehouse.id}&status=in&limit=20`),
    );
    expect(moves.items.find((m) => m.idempotency_key === `whdoc:${doc.id}:${product.id}`)).toMatchObject({ type: "in", quantity: 3 });
  });

  test("[API-WDOC][S2] cancel draft does not change stock", async ({ api, make }) => {
    const { warehouse, product } = await make.scene(5);
    const doc = await (await api.post("warehouse-docs", {
      data: { type: "receipt", warehouse_id: warehouse.id, lines: [{ product_id: product.id, qty: 4 }] },
    })).json();
    const cancelled = await api.post(`warehouse-docs/${doc.id}/cancel`);
    expect(cancelled.status()).toBe(200);
    expect((await cancelled.json()).status).toBe("cancelled");
    expect((await make.stock(warehouse.id, product)).quantity).toBe(5);
    expect((await api.post(`warehouse-docs/${doc.id}/confirm`)).status()).toBe(409);
    expect((await make.stock(warehouse.id, product)).quantity).toBe(5);
  });

  test("[API-WDOC][S3] write-off above free stock stays draft; second confirm does not double; courier 403", async ({ api, apiAs, make }) => {
    const { warehouse, product } = await make.scene(5);
    const over = await (await api.post("warehouse-docs", {
      data: { type: "writeoff", warehouse_id: warehouse.id, lines: [{ product_id: product.id, qty: 9 }] },
    })).json();
    expect((await api.post(`warehouse-docs/${over.id}/confirm`)).status()).toBe(409);
    expect((await (await api.get(`warehouse-docs/${over.id}`)).json()).status).toBe("draft");
    expect((await make.stock(warehouse.id, product)).quantity).toBe(5);

    const doc = await (await api.post("warehouse-docs", {
      data: { type: "receipt", warehouse_id: warehouse.id, lines: [{ product_id: product.id, qty: 2 }] },
    })).json();
    expect((await api.post(`warehouse-docs/${doc.id}/confirm`)).status()).toBe(200);
    expect((await api.post(`warehouse-docs/${doc.id}/confirm`)).status()).toBe(409);
    expect((await make.stock(warehouse.id, product)).quantity).toBe(7);

    const courier = await apiAs("courier1");
    expect((await courier.post("warehouse-docs", {
      data: { type: "receipt", warehouse_id: warehouse.id, lines: [{ product_id: product.id, qty: 1 }] },
    })).status()).toBe(403);
  });

  test("[API-WDOC][S4] supplier return decreases stock", async ({ api, apiAs, make }) => {
    const { warehouse, product } = await make.scene(5);
    const supplier = await make.json<{ id: number; name: string }>(
      await api.post("suppliers", { data: { name: `E2E yetkazuvchi ${make.tag()}` } }),
    );

    const receipt = await make.json<{ supplier_id: number }>(
      await api.post("warehouse-docs", {
        data: { type: "receipt", warehouse_id: warehouse.id, supplier_id: supplier.id, lines: [{ product_id: product.id, qty: 1 }] },
      }),
    );
    expect(receipt.supplier_id).toBe(supplier.id);

    expect((await api.post("warehouse-docs", {
      data: { type: "supplier_return", warehouse_id: warehouse.id, lines: [{ product_id: product.id, qty: 1 }] },
    })).status()).toBe(422);
    expect((await api.post("warehouse-docs", {
      data: { type: "writeoff", warehouse_id: warehouse.id, supplier_id: supplier.id, lines: [{ product_id: product.id, qty: 1 }] },
    })).status()).toBe(422);

    const cancelled = await make.json<{ id: number }>(
      await api.post("warehouse-docs", {
        data: { type: "supplier_return", warehouse_id: warehouse.id, supplier_id: supplier.id, lines: [{ product_id: product.id, qty: 2 }] },
      }),
    );
    expect((await make.stock(warehouse.id, product)).quantity).toBe(5);
    expect((await api.post(`warehouse-docs/${cancelled.id}/cancel`)).status()).toBe(200);
    expect((await make.stock(warehouse.id, product)).quantity).toBe(5);

    const doc = await make.json<{ id: number }>(
      await api.post("warehouse-docs", {
        data: { type: "supplier_return", warehouse_id: warehouse.id, supplier_id: supplier.id, lines: [{ product_id: product.id, qty: 2 }] },
      }),
    );
    expect((await api.post(`warehouse-docs/${doc.id}/confirm`)).status()).toBe(200);
    expect((await make.stock(warehouse.id, product)).quantity).toBe(3);
    expect((await api.post(`warehouse-docs/${doc.id}/confirm`)).status()).toBe(409);
    expect((await make.stock(warehouse.id, product)).quantity).toBe(3);

    const moves = await make.json<{ items: { type: string; quantity: number; idempotency_key: string | null }[] }>(
      await api.get(`stock/movements?warehouse_id=${warehouse.id}&status=out&limit=20`),
    );
    expect(moves.items.find((m) => m.idempotency_key === `whdoc:${doc.id}:${product.id}`)).toMatchObject({ type: "out", quantity: 2 });

    expect((await api.post("warehouse-docs", {
      data: { type: "supplier_return", warehouse_id: warehouse.id, supplier_id: supplier.id, lines: [{ product_id: product.id, qty: 9 }] },
    }).then(async (created) => api.post(`warehouse-docs/${(await created.json()).id}/confirm`))).status()).toBe(409);
    expect((await make.stock(warehouse.id, product)).quantity).toBe(3);

    expect((await api.patch(`suppliers/${supplier.id}`, { data: { name: supplier.name, active: false } })).status()).toBe(200);
    expect((await api.post("warehouse-docs", {
      data: { type: "supplier_return", warehouse_id: warehouse.id, supplier_id: supplier.id, lines: [{ product_id: product.id, qty: 1 }] },
    })).status()).toBe(422);

    const courier = await apiAs("courier1");
    expect((await courier.post("suppliers", { data: { name: "Courier supplier" } })).status()).toBe(403);
  });
});
