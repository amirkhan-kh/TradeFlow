import { expect, test } from "../fixtures";

test.describe("API · units of measure", () => {
  test("[API-UNT][S1] a new unit can be stored on a product, and an omitted unit is dona", async ({ api, make }) => {
    const name = `E2E birlik ${make.tag()}`;
    const unit = await make.json<{ id: number; name: string }>(await api.post("catalogs/units", { data: { name, active: true } }));
    expect(unit.name).toBe(name);
    const product = await make.product({ unit: name });
    expect(product.unit).toBe(name);
    const listed = await make.json<{ items: { sku: string; unit: string }[] }>(await api.get(`products?q=${encodeURIComponent(String(product.sku))}&limit=20`));
    expect(listed.items.find((row) => row.sku === product.sku)?.unit).toBe(name);

    const tag = make.tag();
    const bare = await make.json<{ unit: string }>(
      await api.post("products", { data: { sku: `E2E-${tag}`.slice(0, 40), name: `E2E tovar ${tag}`, category: "E2E sinov", price: 1000 } }),
    );
    expect(bare.unit).toBe("dona");
  });

  test("[API-UNT][S2] an unknown unit is refused, and a saved unit stays after it is closed", async ({ api, make }) => {
    const name = `E2E birlik ${make.tag()}`;
    const unit = await make.json<{ id: number }>(await api.post("catalogs/units", { data: { name, active: true } }));
    expect((await api.post("catalogs/units", { data: { name, active: true } })).status()).toBe(409);

    const product = await make.product({ unit: name });
    expect((await api.patch(`catalogs/units/${unit.id}`, { data: { active: false } })).status()).toBe(200);
    expect((await api.post("products", { data: { sku: `E2E-${make.tag()}`.slice(0, 40), name: "E2E yopiq birlik", category: "E2E sinov", unit: name, price: 1000 } })).status()).toBe(422);

    const kept = await api.put(`products/${product.id}`, {
      data: { sku: product.sku, name: product.name, category: product.category, unit: product.unit, price: product.price, cost: product.cost, active: true },
    });
    expect(kept.status()).toBe(200);
    const missing = `yoq-${make.tag()}`;
    const refused = await api.put(`products/${product.id}`, {
      data: { sku: product.sku, name: product.name, category: product.category, unit: missing, price: product.price, cost: product.cost, active: true },
    });
    expect(refused.status()).toBe(422);
    const after = await make.json<{ items: { sku: string; unit: string }[] }>(await api.get(`products?q=${encodeURIComponent(String(product.sku))}&limit=20`));
    expect(after.items.find((row) => row.sku === product.sku)?.unit).toBe(name);
  });

  test("[API-UNT][S3] a role without access, a guest and a bad unit do not write", async ({ api, apiAs, make }) => {
    const before = await make.json<{ total: number }>(await api.get("catalogs/units?limit=1"));
    const sku = `E2E-${make.tag()}`.slice(0, 40);
    const auditor = await apiAs("auditor1");
    expect((await auditor.post("catalogs/units", { data: { name: `E2E ${make.tag()}`, active: true } })).status()).toBe(403);
    const guest = await apiAs(null);
    expect((await guest.get("catalogs/units")).status()).toBe(401);
    expect((await guest.post("catalogs/units", { data: { name: "kg", active: true } })).status()).toBe(401);
    expect((await api.post("catalogs/units", { data: { name: "x", active: true } })).status()).toBe(422);
    expect((await api.post("products", { data: { sku, name: "E2E yoq birlik", category: "E2E sinov", unit: `yoq-${make.tag()}`, price: 1000 } })).status()).toBe(422);
    const after = await make.json<{ total: number }>(await api.get("catalogs/units?limit=1"));
    expect(Number(after.total)).toBe(Number(before.total));
    const products = await make.json<{ items: { sku: string }[] }>(await api.get(`products?q=${encodeURIComponent(sku)}&limit=20`));
    expect(products.items.some((row) => row.sku === sku)).toBe(false);
  });
});
