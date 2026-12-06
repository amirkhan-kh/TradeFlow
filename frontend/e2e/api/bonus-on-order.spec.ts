import { expect, test } from "../fixtures";

test.describe("API · bonus on the order", () => {
  test("[API-BON][S1] a gift line is reserved on confirm and leaves stock once", async ({ api, make }) => {
    const { warehouse, product, client } = await make.scene(10, 10000);
    const gift = await make.product({ name: `E2E sovg'a ${make.tag()}`, price: 5000 });
    await make.stockIn(warehouse.id, gift.id, 5);
    expect(
      (
        await api.post("bonuses", {
          data: {
            name: `E2E sovg'a qoida ${make.tag()}`,
            kind: "product",
            product_id: product.id,
            min_qty: 2,
            bonus_product_id: gift.id,
            bonus_qty: 1,
            active: true,
          },
        })
      ).status(),
    ).toBe(201);

    const order = await make.json<{ id: number; number: string; total: number; subtotal: number }>(
      await api.post("orders", { data: { client_id: client.id, warehouse_id: warehouse.id, items: [{ product_id: product.id, quantity: 2 }] } }),
    );
    expect(Number(order.total)).toBe(20000);
    expect(Number(order.subtotal)).toBe(20000);

    expect((await make.status(order.id, "confirmed")).status()).toBe(200);
    const confirmed = await make.json<{ items: { product_id: number; quantity: number; price: number; line_kind: string }[] }>(
      await api.get(`orders/${order.id}`),
    );
    const gifts = confirmed.items.filter((line) => line.line_kind === "bonus");
    expect(gifts).toHaveLength(1);
    expect(gifts[0]).toMatchObject({ product_id: gift.id, line_kind: "bonus" });
    expect(Number(gifts[0].quantity)).toBe(1);
    expect(Number(gifts[0].price)).toBe(0);
    expect(await make.stock(warehouse.id, product)).toMatchObject({ quantity: 10, reserved: 2 });
    expect(await make.stock(warehouse.id, gift)).toMatchObject({ quantity: 5, reserved: 1 });

    expect((await make.status(order.id, "shipped")).status()).toBe(200);
    expect(await make.stock(warehouse.id, product)).toMatchObject({ quantity: 8, reserved: 0 });
    expect(await make.stock(warehouse.id, gift)).toMatchObject({ quantity: 4, reserved: 0 });
    const again = await make.status(order.id, "shipped");
    expect(again.status()).toBe(409);
    expect(await make.stock(warehouse.id, product)).toMatchObject({ quantity: 8, reserved: 0 });
    expect(await make.stock(warehouse.id, gift)).toMatchObject({ quantity: 4, reserved: 0 });
  });

  test("[API-BON][S2] a miss, a discount, a shelf return and a short gift do not over-write", async ({ api, make }) => {
    const { warehouse, product, client } = await make.scene(8, 10000);
    expect(
      (
        await api.post("bonuses", {
          data: {
            name: `E2E miss ${make.tag()}`,
            kind: "product",
            product_id: product.id,
            min_qty: 2,
            bonus_product_id: (await make.product()).id,
            bonus_qty: 1,
            active: true,
          },
        })
      ).status(),
    ).toBe(201);
    const small = await make.json<{ id: number; total: number }>(
      await api.post("orders", { data: { client_id: client.id, warehouse_id: warehouse.id, items: [{ product_id: product.id, quantity: 1 }] } }),
    );
    expect(Number(small.total)).toBe(10000);
    const smallFull = await make.json<{ items: { line_kind: string }[] }>(await api.get(`orders/${small.id}`));
    expect(smallFull.items.filter((line) => line.line_kind === "bonus")).toHaveLength(0);

    const priced = await make.product({ price: 10000 });
    await make.stockIn(warehouse.id, priced.id, 4);
    expect(
      (
        await api.post("bonuses", {
          data: { name: `E2E foiz ${make.tag()}`, kind: "discount", product_id: priced.id, min_qty: 1, discount_pct: 10, active: true },
        })
      ).status(),
    ).toBe(201);
    const cut = await make.json<{ total: number; subtotal: number; bonus_discount_pct: number; discount_pct: number }>(
      await api.post("orders", {
        data: { client_id: client.id, warehouse_id: warehouse.id, discount_pct: 10, items: [{ product_id: priced.id, quantity: 1 }] },
      }),
    );
    expect(Number(cut.subtotal)).toBe(10000);
    expect(Number(cut.discount_pct)).toBe(10);
    expect(Number(cut.bonus_discount_pct)).toBe(10);
    expect(Number(cut.total)).toBe(8000);

    const reason = await make.json<{ id: number }>(await api.post("catalogs/return-reasons", { data: { name: `E2E javon ${make.tag()}` } }));
    const back = await make.json<{ id: number; total: number }>(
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
    expect(Number(back.total)).toBe(-20000);
    const backFull = await make.json<{ items: { line_kind: string }[] }>(await api.get(`orders/${back.id}`));
    expect(backFull.items.filter((line) => line.line_kind === "bonus")).toHaveLength(0);

    const sold = await make.product({ price: 10000 });
    const gift = await make.product({ price: 1000 });
    await make.stockIn(warehouse.id, sold.id, 4);
    expect(
      (
        await api.post("bonuses", {
          data: {
            name: `E2E qisqa ${make.tag()}`,
            kind: "product",
            product_id: sold.id,
            min_qty: 2,
            bonus_product_id: gift.id,
            bonus_qty: 1,
            active: true,
          },
        })
      ).status(),
    ).toBe(201);
    const balance = Number((await make.clientRow(client.id)).balance);
    const before = await make.stock(warehouse.id, sold);
    const short = await make.json<{ id: number }>(
      await api.post("orders", { data: { client_id: client.id, warehouse_id: warehouse.id, items: [{ product_id: sold.id, quantity: 2 }] } }),
    );
    expect((await make.status(short.id, "confirmed")).status()).toBe(409);
    const stayed = await make.json<{ status: string }>(await api.get(`orders/${short.id}`));
    expect(stayed.status).toBe("new");
    expect(await make.stock(warehouse.id, sold)).toMatchObject({ quantity: before.quantity, reserved: 0 });
    expect((await make.stock(warehouse.id, gift)).reserved).toBe(0);
    expect(Number((await make.clientRow(client.id)).balance)).toBe(balance);
  });

  test("[API-BON][S3] a guest and a failed confirm leave stock and debt", async ({ api, apiAs, make }) => {
    const { warehouse, product, client } = await make.scene(6, 10000);
    const order = await make.order(client.id, warehouse.id, [{ product_id: product.id, quantity: 1 }]);
    const stock = await make.stock(warehouse.id, product);
    const balance = Number((await make.clientRow(client.id)).balance);

    const auditor = await apiAs("auditor1");
    expect((await auditor.post(`orders/${order.id}/status`, { data: { status: "confirmed" } })).status()).toBe(403);
    expect(await make.stock(warehouse.id, product)).toEqual(stock);
    expect(Number((await make.clientRow(client.id)).balance)).toBe(balance);
    expect((await make.json<{ status: string }>(await api.get(`orders/${order.id}`))).status).toBe("new");

    const guest = await apiAs(null);
    expect((await guest.post("orders", { data: { client_id: client.id, warehouse_id: warehouse.id, items: [{ product_id: product.id, quantity: 1 }] } })).status()).toBe(401);
    expect((await guest.post(`orders/${order.id}/status`, { data: { status: "confirmed" } })).status()).toBe(401);
    expect(await make.stock(warehouse.id, product)).toEqual(stock);
    expect(Number((await make.clientRow(client.id)).balance)).toBe(balance);
  });
});
