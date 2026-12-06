import { expect, type APIRequestContext } from "@playwright/test";
import { test } from "../fixtures";

async function session(
  playwright: { request: { newContext: (opts: { baseURL: string; extraHTTPHeaders: Record<string, string> }) => Promise<APIRequestContext> } },
  baseURL: string,
  user: { username: string; password: string },
) {
  const ctx = await playwright.request.newContext({
    baseURL: `${baseURL}/api/v1/`,
    extraHTTPHeaders: { "x-lang": "uz" },
  });
  expect((await ctx.post("auth/login", { data: { username: user.username, password: user.password } })).status()).toBe(200);
  return ctx;
}

test.describe("API · agent allocation", () => {
  test("[API-ALC][S1] a give leaves the warehouse and a takeback puts it back", async ({ api, make }) => {
    const agent = await make.user("agent");
    const { warehouse, product, client } = await make.scene(10);
    const orders = await make.json<{ total: number | string }>(await api.get("orders?limit=1"));
    const payments = await make.json<{ total: number | string }>(await api.get("payments?limit=1"));
    const before = await make.clientRow(client.id);
    const given = await api.post("agent-allocations", {
      data: { user_id: agent.id, product_id: product.id, warehouse_id: warehouse.id, kind: "give", quantity: 4, occurred_on: "2026-12-05", note: "" },
    });
    expect(given.status()).toBe(201);
    const body = await given.json();
    expect(body.holding).toBe(4);
    expect(body.note).toBeNull();
    expect((await make.stock(warehouse.id, product)).quantity).toBe(6);
    const back = await make.json<{ holding: number }>(
      await api.post("agent-allocations", {
        data: { user_id: agent.id, product_id: product.id, warehouse_id: warehouse.id, kind: "takeback", quantity: 1, occurred_on: "2026-12-06" },
      }),
    );
    expect(back.holding).toBe(3);
    expect((await make.stock(warehouse.id, product)).quantity).toBe(7);
    const summary = await make.json<{ items: { user_id: number; product_id: number; quantity: number }[] }>(
      await api.get(`agent-allocations?q=${encodeURIComponent(String(product.name))}&limit=20`),
    );
    expect(summary.items.some((row) => row.user_id === agent.id && row.product_id === product.id && row.quantity === 3)).toBe(true);
    const moves = await make.json<{ items: { type: string; reference: string; quantity: number }[] }>(
      await api.get(`stock/movements?warehouse_id=${warehouse.id}&limit=20`),
    );
    expect(moves.items.some((row) => row.type === "out" && row.reference === `agent:${agent.id}` && row.quantity === 4)).toBe(true);
    expect(moves.items.some((row) => row.type === "in" && row.reference === `agent:${agent.id}` && row.quantity === 1)).toBe(true);
    expect((await make.clientRow(client.id)).balance).toBe(before.balance);
    expect(String((await make.json<{ total: number | string }>(await api.get("orders?limit=1"))).total)).toBe(String(orders.total));
    expect(String((await make.json<{ total: number | string }>(await api.get("payments?limit=1"))).total)).toBe(String(payments.total));
  });

  test("[API-ALC][S2] reserved stock, an empty bag and a bad holder are refused", async ({ api, make }) => {
    const agent = await make.user("agent");
    const courier = await make.user("courier");
    const { warehouse, product, client } = await make.scene(10);
    const order = await make.order(client.id, warehouse.id, [{ product_id: product.id, quantity: 8 }]);
    expect((await make.status(order.id, "confirmed")).status()).toBe(200);
    const reserved = await make.stock(warehouse.id, product);
    expect(reserved.available).toBe(2);
    expect(reserved.quantity).toBe(10);
    const over = await api.post("agent-allocations", {
      data: { user_id: agent.id, product_id: product.id, warehouse_id: warehouse.id, kind: "give", quantity: 3, occurred_on: "2026-12-05" },
    });
    expect(over.status()).toBe(409);
    expect((await over.json()).error).toBe("Omborda yetarli bo'sh qoldiq yo'q");
    expect((await make.stock(warehouse.id, product)).available).toBe(2);
    const empty = await api.post("agent-allocations", {
      data: { user_id: agent.id, product_id: product.id, warehouse_id: warehouse.id, kind: "takeback", quantity: 1, occurred_on: "2026-12-05" },
    });
    expect(empty.status()).toBe(422);
    expect((await empty.json()).error).toBe("Agentda yetarli tovar yo'q");
    const closed = await make.product({ active: false });
    const dead = await api.post("agent-allocations", {
      data: { user_id: agent.id, product_id: closed.id, warehouse_id: warehouse.id, kind: "give", quantity: 1, occurred_on: "2026-12-05" },
    });
    expect(dead.status()).toBe(422);
    expect((await dead.json()).error).toBe(`Tovar #${closed.id} topilmadi yoki faol emas`);
    expect((await api.post("agent-allocations", { data: { user_id: courier.id, product_id: product.id, warehouse_id: warehouse.id, kind: "give", quantity: 1, occurred_on: "2026-12-05" } })).status()).toBe(422);
    expect((await api.post("agent-allocations", { data: { user_id: agent.id, product_id: product.id, warehouse_id: 99999999, kind: "give", quantity: 1, occurred_on: "2026-12-05" } })).status()).toBe(422);
    expect((await api.post("agent-allocations", { data: { user_id: agent.id, product_id: product.id, warehouse_id: warehouse.id, kind: "give", quantity: 1.5, occurred_on: "2026-12-05" } })).status()).toBe(422);
    expect((await api.post("agent-allocations", { data: { user_id: agent.id, product_id: product.id, warehouse_id: warehouse.id, kind: "give", quantity: 1, occurred_on: "2026-02-31" } })).status()).toBe(422);
    const fit = await make.json<{ holding: number }>(
      await api.post("agent-allocations", {
        data: { user_id: agent.id, product_id: product.id, warehouse_id: warehouse.id, kind: "give", quantity: 2, occurred_on: "2026-12-05" },
      }),
    );
    expect(fit.holding).toBe(2);
    const after = await make.stock(warehouse.id, product);
    expect(after.quantity).toBe(8);
    expect(after.reserved).toBe(8);
    expect(after.available).toBe(0);
    const tooMany = await api.post("agent-allocations", {
      data: { user_id: agent.id, product_id: product.id, warehouse_id: warehouse.id, kind: "takeback", quantity: 3, occurred_on: "2026-12-05" },
    });
    expect(tooMany.status()).toBe(422);
    expect((await make.stock(warehouse.id, product)).quantity).toBe(8);
  });

  test("[API-ALC][S3] another person cannot post or read the bag", async ({ api, apiAs, make, playwright, baseURL }) => {
    const owner = await make.user("agent");
    const other = await make.user("agent");
    const { warehouse, product } = await make.scene(5);
    const created = await api.post("agent-allocations", {
      data: { user_id: owner.id, product_id: product.id, warehouse_id: warehouse.id, kind: "give", quantity: 2, occurred_on: "2026-12-05" },
    });
    expect(created.status()).toBe(201);
    const stock = await make.stock(warehouse.id, product);
    const auditor = await apiAs("auditor1");
    expect((await auditor.post("agent-allocations", { data: { user_id: owner.id, product_id: product.id, warehouse_id: warehouse.id, kind: "give", quantity: 1, occurred_on: "2026-12-05" } })).status()).toBe(403);
    const guest = await apiAs(null);
    expect((await guest.get("agent-allocations")).status()).toBe(401);
    expect((await guest.post("agent-allocations", { data: { user_id: owner.id, product_id: product.id, warehouse_id: warehouse.id, kind: "takeback", quantity: 1, occurred_on: "2026-12-05" } })).status()).toBe(401);
    const ownerCtx = await session(playwright, baseURL!, owner);
    try {
      const otherCtx = await session(playwright, baseURL!, other);
      try {
        expect((await ownerCtx.post("agent-allocations", { data: { user_id: owner.id, product_id: product.id, warehouse_id: warehouse.id, kind: "takeback", quantity: 1, occurred_on: "2026-12-05" } })).status()).toBe(403);
        expect((await otherCtx.get(`agent-allocations/ledger?user_id=${owner.id}`)).status()).toBe(404);
        const hidden = await make.json<{ items: { user_id: number }[] }>(await otherCtx.get("agent-allocations?limit=50"));
        expect(hidden.items.some((row) => row.user_id === owner.id)).toBe(false);
        const own = await make.json<{ items: { quantity: number }[] }>(await ownerCtx.get(`agent-allocations/ledger?user_id=${owner.id}`));
        expect(own.items.some((row) => row.quantity === 2)).toBe(true);
        const seen = await make.json<{ items: { quantity: number }[] }>(await auditor.get(`agent-allocations/ledger?user_id=${owner.id}`));
        expect(seen.items.some((row) => row.quantity === 2)).toBe(true);
      } finally {
        await otherCtx.dispose();
      }
    } finally {
      await ownerCtx.dispose();
    }
    expect((await make.stock(warehouse.id, product)).quantity).toBe(stock.quantity);
  });
});
