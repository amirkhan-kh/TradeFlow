import { expect, test } from "../fixtures";

function utcDay() {
  return new Date().toISOString().slice(0, 10);
}

interface Pivot {
  columns: string[];
  rows: { key: string; cells: Record<string, number>; total: number }[];
  col: string | null;
}

test.describe("API · pivot builder", () => {
  test("[API-PIV][S1] orders pivot counts each status in one warehouse", async ({ api, make }) => {
    const day = utcDay();
    const { warehouse, product, client } = await make.scene(8, 10000);
    const first = await make.order(client.id, warehouse.id, [{ product_id: product.id, quantity: 1 }]);
    await make.order(client.id, warehouse.id, [{ product_id: product.id, quantity: 1 }]);
    expect((await api.post(`orders/${first.id}/status`, { data: { status: "confirmed" } })).status()).toBe(200);

    const table = await make.json<Pivot>(
      await api.get(`reports/pivot?dataset=orders&row=warehouse&col=status&value=count&from=${day}&to=${day}`),
    );
    const line = table.rows.find((row) => row.key === warehouse.name);
    expect(line?.cells.confirmed).toBe(1);
    expect(line?.cells.new).toBe(1);
    expect(line?.total).toBe(2);

    const csv = await api.get(`reports/pivot?dataset=orders&row=warehouse&col=status&value=count&from=${day}&to=${day}&format=csv`);
    expect(csv.headers()["content-type"]).toContain("text/csv");
    expect(await csv.text()).toContain(warehouse.name);

    const xlsx = await api.get(`reports/pivot?dataset=orders&row=warehouse&col=status&value=count&from=${day}&to=${day}&format=xlsx`);
    expect(xlsx.status()).toBe(200);
    expect(xlsx.headers()["content-type"]).toContain("spreadsheetml.sheet");
    expect(xlsx.headers()["content-disposition"]).toContain(".xlsx");
    const bytes = await xlsx.body();
    expect(bytes.subarray(0, 2).toString()).toBe("PK");
    expect(bytes.includes(Buffer.from(String(warehouse.name), "utf8"))).toBe(true);
    expect(bytes.includes(Buffer.from("<v>2</v>"))).toBe(true);
  });

  test("[API-PIV][S2] movements, payments and visits land in their own cells", async ({ api, make }) => {
    const day = utcDay();
    const category = `E2E ${make.tag()}`;
    const warehouse = await make.warehouse();
    const product = await make.product({ category });
    await make.stockIn(warehouse.id, product.id, 5);
    const moves = await make.json<Pivot>(
      await api.get(`reports/pivot?dataset=stock_movements&row=category&col=type&value=quantity&from=${day}&to=${day}`),
    );
    expect(moves.rows.find((row) => row.key === category)?.cells.in).toBe(5);

    const territory = await make.json<{ id: number; name: string }>(
      await api.post("territories", { data: { name: `E2E pivot ${make.tag()}` } }),
    );
    const client = await make.json<{ id: number }>(
      await api.post("clients", { data: { name: `E2E pivot mijoz ${make.tag()}`, territory_id: territory.id, segment: "B" } }),
    );
    expect((await api.post("payments", { data: { client_id: client.id, amount: 900_000_000, method: "cash" } })).status()).toBe(201);
    const paid = await make.json<Pivot>(
      await api.get(`reports/pivot?dataset=payments&row=territory&col=method&value=amount&from=${day}&to=${day}`),
    );
    expect(paid.rows.find((row) => row.key === territory.name)?.cells.cash).toBe(900_000_000);

    const quiet = "2099-01-15";
    const agent = await make.user("agent");
    expect((await api.post("visits", { data: { agent_id: agent.id, planned_at: quiet, client_ids: [client.id] } })).status()).toBe(201);
    const visits = await make.json<Pivot>(
      await api.get(`reports/pivot?dataset=visits&row=agent&col=status&value=count&from=${quiet}&to=${quiet}`),
    );
    expect(visits.rows.find((row) => row.key === agent.full_name)?.cells.planned).toBe(1);
  });

  test("[API-PIV][S3] a bad dataset, a repeated field and a bad range are rejected", async ({ api }) => {
    const day = utcDay();
    expect((await api.get(`reports/pivot?dataset=nope&row=status&value=count&from=${day}&to=${day}`)).status()).toBe(422);
    expect((await api.get(`reports/pivot?dataset=orders&row=nope&value=count&from=${day}&to=${day}`)).status()).toBe(422);
    expect((await api.get(`reports/pivot?dataset=orders&row=status&col=status&value=count&from=${day}&to=${day}`)).status()).toBe(422);
    expect((await api.get("reports/pivot?dataset=orders&row=status&value=count")).status()).toBe(422);
    expect((await api.get("reports/pivot?dataset=orders&row=status&value=count&from=2098-04-02&to=2098-04-01")).status()).toBe(422);

    const open = await makeQuiet(api);
    expect(open.col).toBeNull();
    expect(open.rows).toEqual([]);
  });
});

async function makeQuiet(api: { get: (path: string) => Promise<import("@playwright/test").APIResponse> }) {
  const res = await api.get("reports/pivot?dataset=visits&row=status&value=count&from=2098-08-01&to=2098-08-02");
  expect(res.status()).toBe(200);
  return res.json() as Promise<Pivot>;
}
