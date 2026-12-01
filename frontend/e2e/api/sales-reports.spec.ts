import { expect, test } from "../fixtures";

function utcDay(shift = 0) {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + shift);
  return date.toISOString().slice(0, 10);
}

test.describe("API · territory debts and sales", () => {
  test("[API-RPT][S1] debts group the balance and the debtor count by territory", async ({ api, make }) => {
    const territory = await make.json<{ id: number; name: string }>(
      await api.post("territories", { data: { name: `E2E hudud ${make.tag()}` } }),
    );
    const buyer = await make.json<{ id: number }>(
      await api.post("clients", { data: { name: `E2E qarzdor ${make.tag()}`, territory_id: territory.id, segment: "B" } }),
    );
    await make.json(
      await api.post("clients", { data: { name: `E2E sokin ${make.tag()}`, territory_id: territory.id, segment: "B" } }),
    );
    const { warehouse, product } = await make.scene(8, 10000);
    const order = await make.order(buyer.id, warehouse.id, [{ product_id: product.id, quantity: 2 }]);
    expect((await api.post(`orders/${order.id}/status`, { data: { status: "confirmed" } })).status()).toBe(200);
    expect((await api.post(`orders/${order.id}/status`, { data: { status: "shipped" } })).status()).toBe(200);

    const report = await make.json<{ items: { territory_name: string | null; clients: number; debtors: number; balance: number }[] }>(
      await api.get("reports/debts"),
    );
    expect(report.items.find((row) => row.territory_name === territory.name)).toMatchObject({ clients: 2, debtors: 1, balance: 20000 });

    const csv = await api.get("reports/debts?format=csv");
    expect(csv.headers()["content-type"]).toContain("text/csv");
    expect(await csv.text()).toContain(territory.name);
  });

  test("[API-RPT][S2] AKB counts a sale, not a shelf return; category and channel follow the money", async ({ api, make }) => {
    const day = utcDay();
    const territory = await make.json<{ id: number; name: string }>(
      await api.post("territories", { data: { name: `E2E sotuv ${make.tag()}` } }),
    );
    const channel = await make.json<{ id: number; name: string }>(
      await api.post("catalogs/client-channels", { data: { name: `E2E kanal ${make.tag()}` } }),
    );
    const category = `E2E kat ${make.tag()}`;
    const { warehouse } = await make.scene(8, 10000);
    const own = await make.json<{ id: number }>(
      await api.post("products", {
        data: {
          sku: `E2E-${make.tag()}`.slice(0, 40),
          name: `E2E tovar ${make.tag()}`,
          category,
          unit: "dona",
          price: 10000,
          cost: 7000,
          min_stock: 0,
        },
      }),
    );
    await make.stockIn(warehouse.id, own.id, 8);
    const buyer = await make.json<{ id: number }>(
      await api.post("clients", { data: { name: `E2E oluvchi ${make.tag()}`, territory_id: territory.id, channel_id: channel.id, segment: "B" } }),
    );
    await make.json(
      await api.post("clients", { data: { name: `E2E tinch ${make.tag()}`, territory_id: territory.id, segment: "B" } }),
    );
    const sale = await make.order(buyer.id, warehouse.id, [{ product_id: own.id, quantity: 2 }]);
    expect((await api.post(`orders/${sale.id}/status`, { data: { status: "confirmed" } })).status()).toBe(200);
    expect((await api.post(`orders/${sale.id}/status`, { data: { status: "shipped" } })).status()).toBe(200);

    const reason = await make.json<{ id: number }>(await api.post("catalogs/return-reasons", { data: { name: `E2E rpt ${make.tag()}` } }));
    const returner = await make.json<{ id: number }>(
      await api.post("clients", { data: { name: `E2E qaytaruvchi ${make.tag()}`, territory_id: territory.id, segment: "B" } }),
    );
    const back = await make.json<{ id: number }>(
      await api.post("orders", {
        data: {
          type: "shelf_return",
          client_id: returner.id,
          warehouse_id: warehouse.id,
          return_reason_id: reason.id,
          items: [{ product_id: own.id, quantity: 1 }],
        },
      }),
    );
    expect((await api.post(`orders/${back.id}/status`, { data: { status: "confirmed" } })).status()).toBe(200);
    expect((await api.post(`orders/${back.id}/status`, { data: { status: "shipped" } })).status()).toBe(200);

    const report = await make.json<{
      territories: { territory_name: string | null; okb: number; akb: number; sales: number }[];
      categories: { name: string | null; sales: number }[];
      channels: { name: string | null; sales: number }[];
    }>(await api.get(`reports/sales?from=${day}&to=${day}`));
    expect(report.territories.find((row) => row.territory_name === territory.name)).toMatchObject({ okb: 3, akb: 1, sales: 10000 });
    expect(report.categories.find((row) => row.name === category)).toMatchObject({ sales: 10000 });
    expect(report.channels.find((row) => row.name === channel.name)).toMatchObject({ sales: 20000 });
  });

  test("[API-RPT][S3] a period with no shipment leaves AKB at zero; bad dates are rejected", async ({ api, make }) => {
    const territory = await make.json<{ id: number; name: string }>(
      await api.post("territories", { data: { name: `E2E bosh ${make.tag()}` } }),
    );
    await make.json(await api.post("clients", { data: { name: `E2E bosh mijoz ${make.tag()}`, territory_id: territory.id, segment: "B" } }));

    const quiet = await make.json<{ territories: { territory_name: string | null; okb: number; akb: number; sales: number }[] }>(
      await api.get("reports/sales?from=2098-03-01&to=2098-03-31"),
    );
    expect(quiet.territories.find((row) => row.territory_name === territory.name)).toMatchObject({ okb: 1, akb: 0, sales: 0 });

    expect((await api.get("reports/sales")).status()).toBe(422);
    expect((await api.get("reports/sales?from=2098-04-01&to=2098-03-01")).status()).toBe(422);
    expect((await api.get("reports/sales?from=2098-13-01&to=2098-13-02")).status()).toBe(422);
  });
});
