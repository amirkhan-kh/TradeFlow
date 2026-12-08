import { expect, test } from "../fixtures";

function requestId(tag: string) {
  return `odl-${tag}`.slice(0, 64);
}

async function shipDelivery(
  api: { get: (path: string) => Promise<import("@playwright/test").APIResponse> },
  make: {
    scene: (qty?: number, price?: number) => Promise<{ warehouse: { id: number }; product: { id: number; sku?: unknown }; client: { id: number } }>;
    order: (clientId: number, warehouseId: number, items: { product_id: number; quantity: number }[]) => Promise<{ id: number; number: string; total: number }>;
    status: (orderId: number, status: string, extra?: Record<string, unknown>) => Promise<import("@playwright/test").APIResponse>;
    json: <T>(res: import("@playwright/test").APIResponse) => Promise<T>;
    stock: (warehouseId: number, product: { id: number }) => Promise<{ quantity: number }>;
    clientRow: (id: number) => Promise<{ balance: number }>;
    user: (role: string) => Promise<{ id: number; username: string; password: string }>;
  },
  opts: { qty?: number; assignCourier?: boolean } = {},
) {
  const qty = opts.qty ?? 4;
  const { warehouse, product, client } = await make.scene(20, 10000);
  const order = await make.order(client.id, warehouse.id, [{ product_id: product.id, quantity: qty }]);
  expect((await make.status(order.id, "confirmed")).status()).toBe(200);
  const courier = opts.assignCourier ? await make.user("courier") : null;
  expect((await make.status(order.id, "shipped", courier ? { courier_id: courier.id } : {})).status()).toBe(200);
  const deliveries = await make.json<{ items: { id: number; order_id: number; courier_id: number | null; status: string }[] }>(
    await api.get(`deliveries?q=${encodeURIComponent(order.number)}&limit=20`),
  );
  const delivery = deliveries.items.find((row) => row.order_id === order.id);
  expect(delivery).toBeTruthy();
  return { warehouse, product, client, order, delivery: delivery!, courier };
}

test.describe("API · offline delivery sync", () => {
  test("[API-ODL][S1] the same client_request_id delivers once", async ({ api, make }) => {
    const shipped = await shipDelivery(api, make);
    const rid = requestId(make.tag());
    const body = { status: "delivered", client_request_id: rid };

    const first = await api.patch(`deliveries/${shipped.delivery.id}`, { data: body });
    expect(first.status()).toBe(200);
    const created = await make.json<{ id: number; status: string; client_request_id: string; order_id: number }>(first);
    expect(created).toMatchObject({ id: shipped.delivery.id, status: "delivered", client_request_id: rid });
    expect((await make.json<{ status: string }>(await api.get(`orders/${shipped.order.id}`))).status).toBe("delivered");
    const stockAfter = await make.stock(shipped.warehouse.id, shipped.product);
    const balanceAfter = Number((await make.clientRow(shipped.client.id)).balance);

    const second = await api.patch(`deliveries/${shipped.delivery.id}`, { data: body });
    expect(second.status()).toBe(200);
    const replay = await make.json<{ id: number; status: string; client_request_id: string }>(second);
    expect(replay).toMatchObject({ id: created.id, status: "delivered", client_request_id: rid });
    expect((await make.json<{ status: string }>(await api.get(`orders/${shipped.order.id}`))).status).toBe("delivered");
    expect(await make.stock(shipped.warehouse.id, shipped.product)).toEqual(stockAfter);
    expect(Number((await make.clientRow(shipped.client.id)).balance)).toBe(balanceAfter);

    const listed = await make.json<{ items: { id: number; order_id: number }[] }>(
      await api.get(`deliveries?q=${encodeURIComponent(shipped.order.number)}&limit=20`),
    );
    expect(listed.items.filter((row) => row.order_id === shipped.order.id)).toHaveLength(1);
  });

  test("[API-ODL][S2] failed+restock once; replay does not restock again", async ({ api, make }) => {
    const shipped = await shipDelivery(api, make, { qty: 4 });
    expect((await make.stock(shipped.warehouse.id, shipped.product)).quantity).toBe(16);
    expect(Number((await make.clientRow(shipped.client.id)).balance)).toBe(40000);

    const rid = requestId(make.tag());
    const body = { status: "failed", restock: true, note: "qabul qilmadi", client_request_id: rid };
    const first = await api.patch(`deliveries/${shipped.delivery.id}`, { data: body });
    expect(first.status()).toBe(200);
    const created = await make.json<{ id: number; status: string; client_request_id: string }>(first);
    expect(created).toMatchObject({ id: shipped.delivery.id, status: "failed", client_request_id: rid });
    expect((await make.json<{ status: string }>(await api.get(`orders/${shipped.order.id}`))).status).toBe("returned");
    expect((await make.stock(shipped.warehouse.id, shipped.product)).quantity).toBe(20);
    expect(Number((await make.clientRow(shipped.client.id)).balance)).toBe(0);

    const second = await api.patch(`deliveries/${shipped.delivery.id}`, { data: body });
    expect(second.status()).toBe(200);
    const replay = await make.json<{ id: number; status: string }>(second);
    expect(replay).toMatchObject({ id: created.id, status: "failed" });
    expect((await make.json<{ status: string }>(await api.get(`orders/${shipped.order.id}`))).status).toBe("returned");
    expect((await make.stock(shipped.warehouse.id, shipped.product)).quantity).toBe(20);
    expect(Number((await make.clientRow(shipped.client.id)).balance)).toBe(0);

    const moves = await make.json<{ items: { idempotency_key: string | null }[] }>(
      await api.get(`stock/movements?warehouse_id=${shipped.warehouse.id}&status=in&limit=20`),
    );
    expect(moves.items.filter((row) => row.idempotency_key === `restock:${shipped.order.id}:${shipped.product.id}`)).toHaveLength(1);
  });

  test("[API-ODL][S3] guest 401; bad id 422; courier may patch an assigned row", async ({ api, apiAs, make, playwright, baseURL }) => {
    const shipped = await shipDelivery(api, make, { assignCourier: true });
    expect(shipped.courier).toBeTruthy();

    const guest = await apiAs(null);
    expect(
      (
        await guest.patch(`deliveries/${shipped.delivery.id}`, {
          data: { status: "delivered", client_request_id: requestId(`g-${make.tag()}`) },
        })
      ).status(),
    ).toBe(401);

    expect(
      (
        await api.patch(`deliveries/${shipped.delivery.id}`, {
          data: { status: "delivered", client_request_id: "short" },
        })
      ).status(),
    ).toBe(422);

    const courierCtx = await playwright.request.newContext({
      baseURL: `${baseURL}/api/v1/`,
      extraHTTPHeaders: { "x-lang": "uz" },
    });
    expect(
      (await courierCtx.post("auth/login", { data: { username: shipped.courier!.username, password: shipped.courier!.password } })).status(),
    ).toBe(200);
    const rid = requestId(make.tag());
    const patched = await courierCtx.patch(`deliveries/${shipped.delivery.id}`, {
      data: { status: "delivered", client_request_id: rid },
    });
    expect(patched.status()).toBe(200);
    expect(await make.json<{ status: string; client_request_id: string }>(patched)).toMatchObject({
      status: "delivered",
      client_request_id: rid,
    });
    await courierCtx.dispose();
  });
});
