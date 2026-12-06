import { expect, test } from "../fixtures";

function requestId(tag: string) {
  return `off-${tag}`.slice(0, 64);
}

test.describe("API · offline order sync", () => {
  test("[API-OFF][S1] the same client_request_id creates one order and ignores a body price", async ({ api, make }) => {
    const { warehouse, product } = await make.scene(20, 10000);
    const list = await make.json<{ id: number }>(
      await api.post("price-lists", { data: { name: `E2E off ${make.tag()}`, active: true } }),
    );
    expect((await api.put(`price-lists/${list.id}/items`, { data: { product_id: product.id, price: 7000 } })).status()).toBe(200);
    const priced = await make.json<{ id: number }>(
      await api.post("clients", {
        data: { name: `E2E off mijoz ${make.tag()}`, region: "Toshkent", segment: "B", credit_limit: 0, price_list_id: list.id },
      }),
    );
    const rid = requestId(make.tag());
    const body = {
      client_id: priced.id,
      warehouse_id: warehouse.id,
      client_request_id: rid,
      items: [{ product_id: product.id, quantity: 2, price: 1 }],
    };
    const first = await api.post("orders", { data: body });
    expect(first.status()).toBe(201);
    const created = await make.json<{ id: number; total: number; client_request_id: string; items: { price: number }[] }>(first);
    expect(created.client_request_id).toBe(rid);
    expect(created.total).toBe(14000);
    expect(created.items[0].price).toBe(7000);

    const stockBefore = await make.stock(warehouse.id, product);
    const balanceBefore = Number((await make.clientRow(priced.id)).balance);
    const second = await api.post("orders", { data: body });
    expect(second.status()).toBe(200);
    const replay = await make.json<{ id: number; total: number }>(second);
    expect(replay.id).toBe(created.id);
    expect(replay.total).toBe(created.total);
    expect(await make.stock(warehouse.id, product)).toEqual(stockBefore);
    expect(Number((await make.clientRow(priced.id)).balance)).toBe(balanceBefore);

    const listed = await make.json<{ items: { id: number }[] }>(await api.get("orders?from_phone=1&limit=50"));
    expect(listed.items.some((row) => row.id === created.id)).toBe(true);
  });

  test("[API-OFF][S2] credit failure leaves no row; later the same id creates; agent catalog is scoped", async ({ api, apiAs, make }) => {
    const { warehouse, product } = await make.scene(10, 10000);
    const tight = await make.client({ credit_limit: 5000 });
    const rid = requestId(make.tag());
    const over = await api.post("orders", {
      data: { client_id: tight.id, warehouse_id: warehouse.id, client_request_id: rid, items: [{ product_id: product.id, quantity: 1 }] },
    });
    expect(over.status()).toBe(409);
    expect((await over.json()).error).toMatch(/kredit limiti/i);
    const afterFail = await make.json<{ items: { client_request_id?: string | null }[] }>(await api.get("orders?from_phone=1&limit=100"));
    expect(afterFail.items.some((row) => row.client_request_id === rid)).toBe(false);

    const row = await make.json<{
      name: string;
      region: string;
      agent_id: number | null;
      price_list_id: number | null;
    }>(await api.get(`clients/${tight.id}`));
    expect(
      (
        await api.put(`clients/${tight.id}`, {
          data: {
            name: row.name,
            region: row.region,
            segment: "B",
            credit_limit: 0,
            agent_id: row.agent_id,
            price_list_id: row.price_list_id,
          },
        })
      ).status(),
    ).toBe(200);
    const created = await make.json<{ id: number; client_request_id: string }>(
      await api.post("orders", {
        data: { client_id: tight.id, warehouse_id: warehouse.id, client_request_id: rid, items: [{ product_id: product.id, quantity: 1 }] },
      }),
    );
    expect(created.client_request_id).toBe(rid);

    const agent = await apiAs("agent1");
    const me = await make.json<{ user: { id: number } }>(await agent.get("auth/me"));
    const mine = await make.client({ agent_id: me.user.id });
    const otherAgent = await make.user("agent");
    const theirs = await make.client({ agent_id: otherAgent.id });
    const catalog = await make.json<{
      clients: { id: number }[];
      products: unknown[];
      server_time: string;
    }>(await agent.get("field/catalog"));
    expect(catalog.clients.some((c) => c.id === mine.id)).toBe(true);
    expect(catalog.clients.some((c) => c.id === theirs.id)).toBe(false);
    expect(catalog.server_time).toBeTruthy();
    expect(Array.isArray(catalog.products)).toBe(true);
  });

  test("[API-OFF][S3] a guest and a missing product do not write; a duplicate POST leaves stock", async ({ api, apiAs, make }) => {
    const { warehouse, product, client } = await make.scene(8, 10000);
    const rid = requestId(make.tag());
    const created = await make.json<{ id: number }>(
      await api.post("orders", {
        data: { client_id: client.id, warehouse_id: warehouse.id, client_request_id: rid, items: [{ product_id: product.id, quantity: 1 }] },
      }),
    );
    const stock = await make.stock(warehouse.id, product);
    const balance = Number((await make.clientRow(client.id)).balance);

    const guest = await apiAs(null);
    expect(
      (
        await guest.post("orders", {
          data: {
            client_id: client.id,
            warehouse_id: warehouse.id,
            client_request_id: `g-${make.tag()}`,
            items: [{ product_id: product.id, quantity: 1 }],
          },
        })
      ).status(),
    ).toBe(401);
    expect((await guest.get("field/catalog")).status()).toBe(401);

    expect(
      (
        await api.post("orders", {
          data: {
            client_id: client.id,
            warehouse_id: warehouse.id,
            client_request_id: `bad-${make.tag()}`,
            items: [{ product_id: 99999999, quantity: 1 }],
          },
        })
      ).status(),
    ).toBe(422);

    expect(
      (
        await api.post("orders", {
          data: { client_id: client.id, warehouse_id: warehouse.id, client_request_id: rid, items: [{ product_id: product.id, quantity: 1 }] },
        })
      ).status(),
    ).toBe(200);
    expect(await make.stock(warehouse.id, product)).toEqual(stock);
    expect(Number((await make.clientRow(client.id)).balance)).toBe(balance);
    expect((await make.json<{ id: number }>(await api.get(`orders/${created.id}`))).id).toBe(created.id);
  });
});
