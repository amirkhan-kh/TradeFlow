import { expect, test } from "../fixtures";

test.describe("API · lots and as-of stock", () => {
  test("[API-LOT][S1] FEFO consumes the earlier lot; as-of replays movements", async ({ api, make }) => {
    const { warehouse, product } = await make.scene(5);
    const other = await make.warehouse();

    expect((await api.post("stock/movements", {
      data: { type: "out", warehouse_id: warehouse.id, product_id: product.id, quantity: 1, lot_code: "NO" },
    })).status()).toBe(422);
    expect((await make.stock(warehouse.id, product)).quantity).toBe(5);

    const lotA = await make.json<{ lot_id: number }>(await api.post("stock/movements", {
      data: { type: "in", warehouse_id: warehouse.id, product_id: product.id, quantity: 4, lot_code: "A", expires_at: "2026-01-01" },
    }));
    expect(lotA.lot_id).toBeTruthy();
    await make.json(await api.post("stock/movements", {
      data: { type: "in", warehouse_id: warehouse.id, product_id: product.id, quantity: 4, lot_code: "B", expires_at: "2027-01-01" },
    }));
    expect((await make.stock(warehouse.id, product)).quantity).toBe(13);

    const out = await make.json<{ lot_id: number | null }>(await api.post("stock/movements", {
      data: { type: "out", warehouse_id: warehouse.id, product_id: product.id, quantity: 5 },
    }));
    expect(out.lot_id).toBeNull();
    expect((await make.stock(warehouse.id, product)).quantity).toBe(8);

    const afterOut = await make.json<{ items: { lot_code: string; qty: number; warehouse_id: number }[] }>(
      await api.get(`stock/lots?product_id=${product.id}`),
    );
    expect(afterOut.items.filter((lot) => lot.warehouse_id === warehouse.id)).toEqual([
      expect.objectContaining({ lot_code: "B", qty: 3 }),
    ]);

    const moved = await make.json<{ lot_id: number | null }>(await api.post("stock/movements", {
      data: { type: "transfer", warehouse_id: warehouse.id, to_warehouse_id: other.id, product_id: product.id, quantity: 3 },
    }));
    expect(moved.lot_id).toBeTruthy();
    expect((await make.stock(warehouse.id, product)).quantity).toBe(5);
    expect((await make.stock(other.id, product)).quantity).toBe(3);

    const doc = await make.json<{ id: number; lines: { lot_code: string; expires_at: string }[] }>(
      await api.post("warehouse-docs", {
        data: {
          type: "receipt",
          warehouse_id: warehouse.id,
          lines: [{ product_id: product.id, qty: 2, lot_code: "C", expires_at: "2026-12-15" }],
        },
      }),
    );
    expect(doc.lines[0]).toMatchObject({ lot_code: "C", expires_at: "2026-12-15" });
    expect((await make.stock(warehouse.id, product)).quantity).toBe(5);
    expect((await api.post(`warehouse-docs/${doc.id}/confirm`)).status()).toBe(200);
    expect((await api.post(`warehouse-docs/${doc.id}/confirm`)).status()).toBe(409);
    expect((await make.stock(warehouse.id, product)).quantity).toBe(7);

    expect((await api.post("warehouse-docs", {
      data: { type: "writeoff", warehouse_id: warehouse.id, lines: [{ product_id: product.id, qty: 1, lot_code: "Z" }] },
    })).status()).toBe(422);
    expect((await api.post("stock/movements", {
      data: { type: "in", warehouse_id: warehouse.id, product_id: product.id, quantity: 1, lot_code: "C", expires_at: "2028-01-01" },
    })).status()).toBe(409);
    expect((await make.stock(warehouse.id, product)).quantity).toBe(7);

    const lots = await make.json<{ items: { lot_code: string; qty: number; expires_at: string; warehouse_id: number }[] }>(
      await api.get(`stock/lots?product_id=${product.id}`),
    );
    expect(lots.items.find((lot) => lot.warehouse_id === warehouse.id && lot.lot_code === "C")).toMatchObject({
      qty: 2,
      expires_at: "2026-12-15",
    });
    expect(lots.items.find((lot) => lot.warehouse_id === other.id && lot.lot_code === "B")).toMatchObject({
      qty: 3,
      expires_at: "2027-01-01",
    });

    const sku = encodeURIComponent(String(product.sku));
    const later = await make.json<{ items: { warehouse_id: number; quantity: number }[] }>(
      await api.get(`stock/as-of?date=2099-01-01&q=${sku}`),
    );
    expect(later.items.find((row) => row.warehouse_id === warehouse.id)?.quantity).toBe(7);
    expect(later.items.find((row) => row.warehouse_id === other.id)?.quantity).toBe(3);
    const early = await make.json<{ items: unknown[] }>(
      await api.get(`stock/as-of?date=1999-01-01&q=${sku}`),
    );
    expect(early.items).toEqual([]);
    expect((await api.get("stock/as-of")).status()).toBe(422);
  });
});
