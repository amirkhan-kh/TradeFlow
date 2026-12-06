import { expect, test } from "../fixtures";

test.describe("API · bonus rules", () => {
  test("[API-BNS][S1] a product bonus is listed and matched by quantity", async ({ api, make }) => {
    const bought = await make.product({ name: `E2E bonus tovar ${make.tag()}` });
    const gift = await make.product({ name: `E2E bonus sovg'a ${make.tag()}` });
    const name = `E2E bonus ${make.tag()}`;
    const created = await make.json<{ id: number; kind: string; bonus_qty: number }>(
      await api.post("bonuses", {
        data: { name, kind: "product", product_id: bought.id, min_qty: 10, bonus_product_id: gift.id, bonus_qty: 1, active: true },
      }),
    );
    expect(created.kind).toBe("product");
    expect(Number(created.bonus_qty)).toBe(1);

    const higher = await make.json<{ id: number }>(
      await api.post("bonuses", {
        data: { name: `${name} 20`, kind: "product", product_id: bought.id, min_qty: 20, bonus_product_id: gift.id, bonus_qty: 2, active: true },
      }),
    );

    const both = await make.json<{ items: { id: number; min_qty: number }[] }>(await api.get(`bonuses/match?product_id=${bought.id}&qty=25`));
    expect(both.items.map((row) => row.id)).toEqual([higher.id, created.id]);
    const one = await make.json<{ items: { id: number }[] }>(await api.get(`bonuses/match?product_id=${bought.id}&qty=10`));
    expect(one.items.map((row) => row.id)).toEqual([created.id]);
    const none = await make.json<{ items: unknown[] }>(await api.get(`bonuses/match?product_id=${bought.id}&qty=9`));
    expect(none.items).toHaveLength(0);

    const list = await make.json<{ items: { id: number }[] }>(await api.get(`bonuses?q=${encodeURIComponent(name)}&limit=20`));
    expect(list.items.some((row) => row.id === created.id)).toBe(true);

    const renamed = await make.json<{ name: string }>(
      await api.patch(`bonuses/${created.id}`, {
        data: { name: `${name} yangi`, kind: "product", product_id: bought.id, min_qty: 10, bonus_product_id: gift.id, bonus_qty: 1, active: true },
      }),
    );
    expect(renamed.name).toBe(`${name} yangi`);
  });

  test("[API-BNS][S2] a duplicate, a closed product and a mixed rule are refused", async ({ api, make }) => {
    const bought = await make.product();
    const gift = await make.product();
    const name = `E2E bonus ${make.tag()}`;
    const body = { name, kind: "product" as const, product_id: bought.id, min_qty: 5, bonus_product_id: gift.id, bonus_qty: 1, active: true };
    expect((await api.post("bonuses", { data: body })).status()).toBe(201);
    expect((await api.post("bonuses", { data: body })).status()).toBe(409);

    const closed = await make.product();
    expect(
      (
        await api.put(`products/${closed.id}`, {
          data: { sku: closed.sku, name: closed.name, category: closed.category, unit: closed.unit, price: closed.price, cost: closed.cost, active: false },
        })
      ).status(),
    ).toBe(200);
    const inactive = await api.post("bonuses", {
      data: { name: `E2E yopiq ${make.tag()}`, kind: "discount", product_id: closed.id, min_qty: 1, discount_pct: 5, active: true },
    });
    expect(inactive.status()).toBe(404);

    expect((await api.post("bonuses", { data: { name: `E2E foiz ${make.tag()}`, kind: "discount", product_id: bought.id, min_qty: 1, discount_pct: 60 } })).status()).toBe(422);
    expect((await api.post("bonuses", { data: { name: `E2E aralash ${make.tag()}`, kind: "product", product_id: bought.id, min_qty: 1, discount_pct: 5 } })).status()).toBe(422);
    const mixed = await api.post("bonuses", {
      data: { name: `E2E chegirma tovar ${make.tag()}`, kind: "discount", product_id: bought.id, min_qty: 1, discount_pct: 5, bonus_product_id: gift.id, bonus_qty: 1 },
    });
    expect(mixed.status()).toBe(422);

    const off = await make.json<{ id: number }>(
      await api.post("bonuses", { data: { name: `E2E o'chiq ${make.tag()}`, kind: "discount", product_id: bought.id, min_qty: 3, discount_pct: 5, active: true } }),
    );
    await make.json(
      await api.patch(`bonuses/${off.id}`, { data: { name: `E2E o'chiq ${make.tag()}`, kind: "discount", product_id: bought.id, min_qty: 3, discount_pct: 5, active: false } }),
    );
    const matched = await make.json<{ items: { id: number }[] }>(await api.get(`bonuses/match?product_id=${bought.id}&qty=3`));
    expect(matched.items.some((row) => row.id === off.id)).toBe(false);
  });

  test("[API-BNS][S3] a role without access, a guest and a bad body do not write", async ({ api, apiAs, make }) => {
    const before = await make.json<{ total: number }>(await api.get("bonuses?limit=1"));
    const auditor = await apiAs("auditor1");
    expect((await auditor.post("bonuses", { data: { name: "X", kind: "discount", product_id: 1, min_qty: 1, discount_pct: 1 } })).status()).toBe(403);
    const guest = await apiAs(null);
    expect((await guest.get("bonuses")).status()).toBe(401);
    expect((await guest.post("bonuses", { data: { name: "X", kind: "discount", product_id: 1, min_qty: 1, discount_pct: 1 } })).status()).toBe(401);
    expect((await api.post("bonuses", { data: { name: "X", kind: "discount" } })).status()).toBe(422);
    expect((await api.get("bonuses/99999999")).status()).toBe(404);
    expect((await api.get("bonuses/match?product_id=1")).status()).toBe(422);
    const after = await make.json<{ total: number }>(await api.get("bonuses?limit=1"));
    expect(after.total).toBe(before.total);
  });
});
