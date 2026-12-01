import { expect, test } from "../fixtures";

test.describe("API · warehouse reports", () => {
  test("[API-WHR][S1] material totals match movements and value is qty × cost", async ({ api, make }) => {
    const { warehouse, product } = await make.scene(5);
    const other = await make.warehouse();
    expect((await api.post("stock/movements", {
      data: { type: "out", warehouse_id: warehouse.id, product_id: product.id, quantity: 2 },
    })).status()).toBe(201);
    expect((await api.post("stock/movements", {
      data: { type: "transfer", warehouse_id: warehouse.id, to_warehouse_id: other.id, product_id: product.id, quantity: 1 },
    })).status()).toBe(201);

    const sku = encodeURIComponent(String(product.sku));
    const material = await make.json<{
      dataset: string;
      items: { warehouse_id: number; qty_in: number; qty_out: number; qty_transfer_in: number; qty_transfer_out: number; net: number }[];
      totals: { qty_in: number; net: number };
    }>(await api.get(`stock/reports/material?from=2000-01-01&to=2099-01-01&q=${sku}`));
    expect(material.dataset).toBe("stock_material");
    const source = material.items.find((row) => row.warehouse_id === warehouse.id);
    const dest = material.items.find((row) => row.warehouse_id === other.id);
    expect(source).toMatchObject({ qty_in: 5, qty_out: 2, qty_transfer_out: 1, qty_transfer_in: 0, net: 2 });
    expect(dest).toMatchObject({ qty_in: 0, qty_transfer_in: 1, net: 1 });
    expect(material.totals.qty_in).toBe(5);
    expect(material.totals.net).toBe(3);

    const value = await make.json<{
      dataset: string;
      items: { warehouse_id: number; quantity: number; value: string }[];
      totals: { quantity: number; value: string };
    }>(await api.get(`stock/reports/value?q=${sku}`));
    expect(value.dataset).toBe("stock_value");
    expect(value.items.find((row) => row.warehouse_id === warehouse.id)).toMatchObject({ quantity: 2 });
    expect(Number(value.items.find((row) => row.warehouse_id === warehouse.id)?.value)).toBe(14000);
    expect(value.items.find((row) => row.warehouse_id === other.id)).toMatchObject({ quantity: 1 });
    expect(Number(value.totals.value)).toBe(21000);
    expect(value.totals.quantity).toBe(3);

    const csv = await api.get(`stock/reports/material?format=csv&from=2000-01-01&to=2099-01-01&q=${sku}`);
    expect(csv.status()).toBe(200);
    expect(csv.headers()["content-type"]).toContain("text/csv");
    const text = await csv.text();
    expect(text).toContain(String(product.sku));
    expect(text).toContain("Kirim");
  });

  test("[API-WHR][S2] warehouse filter and an empty past range", async ({ api, make }) => {
    const { warehouse, product } = await make.scene(3);
    const other = await make.warehouse();
    await make.json(await api.post("stock/movements", {
      data: { type: "transfer", warehouse_id: warehouse.id, to_warehouse_id: other.id, product_id: product.id, quantity: 1 },
    }));
    const sku = encodeURIComponent(String(product.sku));
    const only = await make.json<{ items: { warehouse_id: number; qty_transfer_out: number }[] }>(
      await api.get(`stock/reports/material?from=2000-01-01&to=2099-01-01&warehouse_id=${warehouse.id}&q=${sku}`),
    );
    expect(only.items).toHaveLength(1);
    expect(only.items[0]).toMatchObject({ warehouse_id: warehouse.id, qty_transfer_out: 1 });

    const past = await make.json<{ items: unknown[]; totals: { net: number } }>(
      await api.get(`stock/reports/material?from=1999-01-01&to=1999-01-02&q=${sku}`),
    );
    expect(past.items).toEqual([]);
    expect(past.totals.net).toBe(0);

    const fresh = await make.product();
    const empty = await make.json<{ items: unknown[] }>(
      await api.get(`stock/reports/value?q=${encodeURIComponent(String(fresh.sku))}`),
    );
    expect(empty.items).toEqual([]);
  });

  test("[API-WHR][S3] bad dates and no session", async ({ api, apiAs }) => {
    expect((await api.get("stock/reports/material")).status()).toBe(422);
    expect((await api.get("stock/reports/material?from=2026-02-01&to=2026-01-01")).status()).toBe(422);
    expect((await api.get("stock/reports/material?from=nope&to=2026-01-01")).status()).toBe(422);
    const anon = await apiAs(null, {});
    expect((await anon.get("stock/reports/value")).status()).toBe(401);
    expect((await anon.get("stock/reports/material?format=csv&from=2000-01-01&to=2099-01-01")).status()).toBe(401);
  });
});
