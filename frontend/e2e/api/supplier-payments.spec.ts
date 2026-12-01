import { expect, test } from "../fixtures";

test.describe("API · supplier accounts payable", () => {
  test("[API-AP][S1] a confirmed receipt raises the balance; a payment lowers it", async ({ api, make }) => {
    const { warehouse, product } = await make.scene(5);
    const supplier = await make.json<{ id: number }>(await api.post("suppliers", { data: { name: `E2E ap ${make.tag()}` } }));
    const doc = await make.json<{ id: number }>(
      await api.post("warehouse-docs", {
        data: { type: "receipt", warehouse_id: warehouse.id, supplier_id: supplier.id, lines: [{ product_id: product.id, qty: 2 }] },
      }),
    );
    expect((await api.post(`warehouse-docs/${doc.id}/confirm`)).status()).toBe(200);

    const owed = await make.json<{ balance: number; ledger: { kind: string; debit: number; credit: number }[] }>(
      await api.get(`suppliers/${supplier.id}`),
    );
    expect(owed.balance).toBe(14000);
    expect(owed.ledger[0]).toMatchObject({ kind: "receipt", debit: 14000, credit: 0 });
    expect(await make.stock(warehouse.id, product)).toMatchObject({ quantity: 7 });

    expect((await api.post(`suppliers/${supplier.id}/payments`, { data: { amount: 5000, method: "cash" } })).status()).toBe(201);
    const paid = await make.json<{ balance: number; ledger: { kind: string; credit: number }[] }>(await api.get(`suppliers/${supplier.id}`));
    expect(paid.balance).toBe(9000);
    expect(paid.ledger[0]).toMatchObject({ kind: "payment", credit: 5000 });
    expect(await make.stock(warehouse.id, product)).toMatchObject({ quantity: 7 });
  });

  test("[API-AP][S2] a return lowers the debt; a second confirm and a receipt without a supplier do not", async ({ api, make }) => {
    const { warehouse, product } = await make.scene(5);
    const supplier = await make.json<{ id: number }>(await api.post("suppliers", { data: { name: `E2E ap2 ${make.tag()}` } }));
    const receipt = await make.json<{ id: number }>(
      await api.post("warehouse-docs", {
        data: { type: "receipt", warehouse_id: warehouse.id, supplier_id: supplier.id, lines: [{ product_id: product.id, qty: 1 }] },
      }),
    );
    expect((await api.post(`warehouse-docs/${receipt.id}/confirm`)).status()).toBe(200);
    expect((await make.json<{ balance: number }>(await api.get(`suppliers/${supplier.id}`))).balance).toBe(7000);

    const back = await make.json<{ id: number }>(
      await api.post("warehouse-docs", {
        data: { type: "supplier_return", warehouse_id: warehouse.id, supplier_id: supplier.id, lines: [{ product_id: product.id, qty: 1 }] },
      }),
    );
    expect((await api.post(`warehouse-docs/${back.id}/confirm`)).status()).toBe(200);
    expect((await make.json<{ balance: number }>(await api.get(`suppliers/${supplier.id}`))).balance).toBe(0);
    expect((await api.post(`warehouse-docs/${back.id}/confirm`)).status()).toBe(409);
    expect((await make.json<{ balance: number }>(await api.get(`suppliers/${supplier.id}`))).balance).toBe(0);
    expect(await make.stock(warehouse.id, product)).toMatchObject({ quantity: 5 });

    const loose = await make.json<{ id: number }>(
      await api.post("warehouse-docs", {
        data: { type: "receipt", warehouse_id: warehouse.id, lines: [{ product_id: product.id, qty: 1 }] },
      }),
    );
    expect((await api.post(`warehouse-docs/${loose.id}/confirm`)).status()).toBe(200);
    expect((await make.json<{ balance: number }>(await api.get(`suppliers/${supplier.id}`))).balance).toBe(0);
  });

  test("[API-AP][S3] role, missing supplier and a non-positive amount write nothing; overpay is allowed", async ({ api, apiAs, make }) => {
    const courier = await apiAs("courier1");
    const supplier = await make.json<{ id: number; name: string }>(await api.post("suppliers", { data: { name: `E2E ap3 ${make.tag()}` } }));
    expect((await courier.post(`suppliers/${supplier.id}/payments`, { data: { amount: 1000, method: "cash" } })).status()).toBe(403);
    expect((await api.post("suppliers/999999999/payments", { data: { amount: 1000, method: "cash" } })).status()).toBe(404);
    expect((await api.post(`suppliers/${supplier.id}/payments`, { data: { amount: 0, method: "cash" } })).status()).toBe(422);

    const { warehouse, product } = await make.scene(4);
    const doc = await make.json<{ id: number }>(
      await api.post("warehouse-docs", {
        data: { type: "receipt", warehouse_id: warehouse.id, supplier_id: supplier.id, lines: [{ product_id: product.id, qty: 1 }] },
      }),
    );
    expect((await api.post(`warehouse-docs/${doc.id}/confirm`)).status()).toBe(200);
    expect((await api.post(`suppliers/${supplier.id}/payments`, { data: { amount: 10000, method: "transfer" } })).status()).toBe(201);
    expect((await make.json<{ balance: number }>(await api.get(`suppliers/${supplier.id}`))).balance).toBe(-3000);
    expect(await make.stock(warehouse.id, product)).toMatchObject({ quantity: 5 });

    expect((await api.patch(`suppliers/${supplier.id}`, { data: { name: supplier.name, active: false } })).status()).toBe(200);
    expect((await api.post(`suppliers/${supplier.id}/payments`, { data: { amount: 1000, method: "card" } })).status()).toBe(201);
    expect((await make.json<{ balance: number }>(await api.get(`suppliers/${supplier.id}`))).balance).toBe(-4000);
  });
});
