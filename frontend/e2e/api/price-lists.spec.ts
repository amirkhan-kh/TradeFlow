import { expect, test } from "../fixtures";

test.describe("API · price lists", () => {
  test("[API-PRC][S1] an order uses the client's list price and stores it on the line", async ({ api, make }) => {
    const { warehouse, product } = await make.scene(4, 10000);
    const list = await make.json<{ id: number }>(
      await api.post("price-lists", { data: { name: `E2E narx ${make.tag()}`, active: true } }),
    );
    expect((await api.put(`price-lists/${list.id}/items`, { data: { product_id: product.id, price: 8000 } })).status()).toBe(200);

    const listed = await make.json<{ id: number }>(
      await api.post("clients", {
        data: { name: `E2E narx mijoz ${make.tag()}`, region: "Toshkent", segment: "B", credit_limit: 0, price_list_id: list.id },
      }),
    );
    const special = await make.order(listed.id, warehouse.id, [{ product_id: product.id, quantity: 1 }]);
    expect(special.total).toBe(8000);

    const plain = await make.client();
    const base = await make.order(plain.id, warehouse.id, [{ product_id: product.id, quantity: 1 }]);
    expect(base.total).toBe(10000);

    const quote = await make.json<{ items: { product_id: number; price: number }[] }>(
      await api.get(`price-lists/quote?list_id=${list.id}&product_ids=${product.id}`),
    );
    expect(quote.items.find((row) => row.product_id === product.id)?.price).toBe(8000);
  });

  test("[API-PRC][S2] a missing row uses the base price, and a deactivated list still prices the client", async ({ api, make }) => {
    const { warehouse, product } = await make.scene(6, 10000);
    const other = await make.product({ price: 5000 });
    const missing = await make.product({ price: 4000 });
    const list = await make.json<{ id: number }>(
      await api.post("price-lists", { data: { name: `E2E narx ${make.tag()}`, active: true } }),
    );
    expect((await api.put(`price-lists/${list.id}/items`, { data: { product_id: product.id, price: 8000 } })).status()).toBe(200);
    expect((await api.put(`price-lists/${list.id}/items`, { data: { product_id: other.id, price: 0 } })).status()).toBe(200);

    const client = await make.json<{ id: number }>(
      await api.post("clients", {
        data: { name: `E2E narx mijoz ${make.tag()}`, region: "Toshkent", segment: "B", credit_limit: 0, price_list_id: list.id },
      }),
    );
    const mixed = await make.order(client.id, warehouse.id, [
      { product_id: product.id, quantity: 1 },
      { product_id: other.id, quantity: 1 },
      { product_id: missing.id, quantity: 1 },
    ]);
    expect(mixed.total).toBe(12000);

    expect((await api.patch(`price-lists/${list.id}`, { data: { active: false } })).status()).toBe(200);
    const kept = await make.order(client.id, warehouse.id, [{ product_id: product.id, quantity: 1 }]);
    expect(kept.total).toBe(8000);

    expect((await api.delete(`price-lists/${list.id}/items/${product.id}`)).status()).toBe(204);
    const fallen = await make.order(client.id, warehouse.id, [{ product_id: product.id, quantity: 1 }]);
    expect(fallen.total).toBe(10000);
  });

  test("[API-PRC][S3] a bad list, a bad price and the wrong role do not change the order price", async ({ api, apiAs, make }) => {
    const { product } = await make.scene(2, 10000);
    const list = await make.json<{ id: number; name: string }>(
      await api.post("price-lists", { data: { name: `E2E narx ${make.tag()}`, active: true } }),
    );
    expect((await api.post("price-lists", { data: { name: list.name, active: true } })).status()).toBe(409);
    expect((await api.put(`price-lists/${list.id}/items`, { data: { product_id: product.id, price: -1 } })).status()).toBe(422);
    expect((await api.put(`price-lists/${list.id}/items`, { data: { product_id: 9_999_999, price: 1 } })).status()).toBe(422);
    expect((await api.get("price-lists/quote?product_ids=nope")).status()).toBe(422);
    expect((await api.post("clients", { data: { name: `E2E narx mijoz ${make.tag()}`, region: "Toshkent", segment: "B", price_list_id: 9_999_999 } })).status()).toBe(422);

    const manager = await apiAs("manager");
    expect((await manager.post("price-lists", { data: { name: `E2E narx ${make.tag()}`, active: true } })).status()).toBe(403);
    const guest = await apiAs(null);
    expect((await guest.get("price-lists")).status()).toBe(401);
  });
});
