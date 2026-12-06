import { expect, test } from "../fixtures";

function utcDay(shift = 0) {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + shift);
  return date.toISOString().slice(0, 10);
}

test.describe("API · RFM", () => {
  test("[API-RFM][S1] a same-day repeat buyer is champion and a single small sale is new", async ({ api, make }) => {
    const day = utcDay();
    const { warehouse, product } = await make.scene(20, 10000);
    const championName = `E2E sodiq ${make.tag()}`;
    const freshName = `E2E yangi ${make.tag()}`;
    const champion = await make.client({ name: championName });
    const fresh = await make.client({ name: freshName });

    const first = await make.order(champion.id, warehouse.id, [{ product_id: product.id, quantity: 6 }]);
    const second = await make.order(champion.id, warehouse.id, [{ product_id: product.id, quantity: 6 }]);
    expect(first.total + second.total).toBe(120000);
    for (const order of [first, second]) {
      expect((await make.status(order.id, "confirmed")).status()).toBe(200);
      expect((await make.status(order.id, "shipped")).status()).toBe(200);
    }
    const small = await make.order(fresh.id, warehouse.id, [{ product_id: product.id, quantity: 1 }]);
    expect(small.total).toBe(10000);
    expect((await make.status(small.id, "confirmed")).status()).toBe(200);
    expect((await make.status(small.id, "shipped")).status()).toBe(200);

    const loyal = await make.json<{
      total: number;
      items: { client_id: number; recency_days: number; frequency: number; monetary: number; r: number; f: number; m: number; segment: string }[];
    }>(await api.get(`reports/rfm?from=${day}&to=${day}&q=${encodeURIComponent(championName)}`));
    expect(loyal.total).toBe(1);
    expect(loyal.items[0]).toMatchObject({
      client_id: champion.id,
      recency_days: 0,
      frequency: 2,
      monetary: 120000,
      r: 5,
      f: 3,
      m: 3,
      segment: "champion",
    });

    const newbie = await make.json<{ items: { client_id: number; frequency: number; monetary: number; r: number; f: number; m: number; segment: string; recency_days: number }[] }>(
      await api.get(`reports/rfm?from=${day}&to=${day}&q=${encodeURIComponent(freshName)}`),
    );
    expect(newbie.items[0]).toMatchObject({ client_id: fresh.id, recency_days: 0, frequency: 1, monetary: 10000, r: 5, f: 1, m: 1, segment: "new" });

    const csv = await api.get(`reports/rfm?format=csv&from=${day}&to=${day}&q=${encodeURIComponent(championName)}`);
    expect(csv.headers()["content-type"]).toContain("text/csv");
    const text = await csv.text();
    expect(text).toContain(championName);
    expect(text).toContain("Sodiq");
  });

  test("[API-RFM][S2] the window end moves regular, risk and sleeping; a shelf return is not a purchase", async ({ api, make }) => {
    const day = utcDay();
    const { warehouse, product } = await make.scene(20, 10000);
    const riskName = `E2E xavf ${make.tag()}`;
    const sleepName = `E2E uxlash ${make.tag()}`;
    const regularName = `E2E oddiy ${make.tag()}`;
    const risk = await make.client({ name: riskName });
    const sleeping = await make.client({ name: sleepName });
    const regular = await make.client({ name: regularName });

    for (const order of [
      await make.order(risk.id, warehouse.id, [{ product_id: product.id, quantity: 6 }]),
      await make.order(risk.id, warehouse.id, [{ product_id: product.id, quantity: 6 }]),
      await make.order(sleeping.id, warehouse.id, [{ product_id: product.id, quantity: 1 }]),
      await make.order(regular.id, warehouse.id, [{ product_id: product.id, quantity: 1 }]),
    ]) {
      expect((await make.status(order.id, "confirmed")).status()).toBe(200);
      expect((await make.status(order.id, "shipped")).status()).toBe(200);
    }

    const reason = await make.json<{ id: number }>(await api.post("catalogs/return-reasons", { data: { name: `E2E rfm ${make.tag()}` } }));
    const returnName = `E2E qaytish ${make.tag()}`;
    const returner = await make.client({ name: returnName });
    const back = await make.json<{ id: number }>(
      await api.post("orders", {
        data: {
          type: "shelf_return",
          client_id: returner.id,
          warehouse_id: warehouse.id,
          return_reason_id: reason.id,
          items: [{ product_id: product.id, quantity: 1 }],
        },
      }),
    );
    expect((await make.status(back.id, "confirmed")).status()).toBe(200);
    expect((await make.status(back.id, "shipped")).status()).toBe(200);

    const stockBefore = await make.stock(warehouse.id, product);
    const balanceBefore = (await make.clientRow(risk.id)).balance;

    const cold = `from=${day}&to=${utcDay(200)}`;
    const atRisk = await make.json<{ items: { frequency: number; monetary: number; recency_days: number; r: number; f: number; m: number; segment: string }[] }>(
      await api.get(`reports/rfm?${cold}&q=${encodeURIComponent(riskName)}`),
    );
    expect(atRisk.items[0]).toMatchObject({ frequency: 2, monetary: 120000, recency_days: 200, r: 1, f: 3, m: 3, segment: "risk" });

    const asleep = await make.json<{ items: { segment: string; r: number; f: number }[] }>(
      await api.get(`reports/rfm?${cold}&q=${encodeURIComponent(sleepName)}`),
    );
    expect(asleep.items[0]).toMatchObject({ segment: "sleeping", r: 1, f: 1 });

    const plain = await make.json<{ items: { segment: string; recency_days: number; r: number; f: number }[] }>(
      await api.get(`reports/rfm?from=${day}&to=${utcDay(40)}&q=${encodeURIComponent(regularName)}`),
    );
    expect(plain.items[0]).toMatchObject({ segment: "regular", recency_days: 40, r: 3, f: 1 });

    const returned = await make.json<{ items: unknown[]; total: number }>(
      await api.get(`reports/rfm?from=${day}&to=${day}&q=${encodeURIComponent(returnName)}`),
    );
    expect(returned.total).toBe(0);
    expect(returned.items).toEqual([]);

    expect(await make.stock(warehouse.id, product)).toEqual(stockBefore);
    expect((await make.clientRow(risk.id)).balance).toBe(balanceBefore);
  });

  test("[API-RFM][S3] a quiet window is empty; bad dates are 422; a guest is 401", async ({ api, apiAs, make }) => {
    const { warehouse, product, client } = await make.scene(5, 10000);
    const stockBefore = await make.stock(warehouse.id, product);
    const balanceBefore = (await make.clientRow(client.id)).balance;

    const quiet = await make.json<{ items: unknown[]; total: number }>(await api.get("reports/rfm?from=2098-03-01&to=2098-03-31"));
    expect(quiet.total).toBe(0);
    expect(quiet.items).toEqual([]);

    const missing = await api.get("reports/rfm");
    expect(missing.status()).toBe(422);
    expect(await missing.json()).toMatchObject({ error: "Sana kerak" });

    const impossible = await api.get("reports/rfm?from=2026-02-31&to=2026-03-01");
    expect(impossible.status()).toBe(422);
    expect(await impossible.json()).toMatchObject({ error: "Sana noto'g'ri" });

    const reversed = await api.get("reports/rfm?from=2026-04-02&to=2026-04-01");
    expect(reversed.status()).toBe(422);
    expect(await reversed.json()).toMatchObject({ error: "Boshlang'ich sana tugash sanasidan keyin" });

    const anon = await apiAs(null);
    expect((await anon.get("reports/rfm?from=2098-03-01&to=2098-03-31")).status()).toBe(401);

    expect(await make.stock(warehouse.id, product)).toEqual(stockBefore);
    expect((await make.clientRow(client.id)).balance).toBe(balanceBefore);
  });
});
