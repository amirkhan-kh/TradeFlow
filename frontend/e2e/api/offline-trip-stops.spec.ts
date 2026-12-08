import { expect, test } from "../fixtures";

function requestId(tag: string) {
  return `ots-${tag}`.slice(0, 64);
}

async function startedTrip(
  api: {
    get: (path: string) => Promise<import("@playwright/test").APIResponse>;
    post: (path: string, init: { data: unknown }) => Promise<import("@playwright/test").APIResponse>;
  },
  make: {
    tag: () => string;
    warehouse: () => Promise<{ id: number }>;
    product: (data?: { price?: number }) => Promise<{ id: number; sku?: unknown }>;
    stockIn: (warehouseId: number, productId: number, qty: number) => Promise<unknown>;
    client: (data?: Record<string, unknown>) => Promise<{ id: number }>;
    user: (role: string) => Promise<{ id: number; username: string; password: string }>;
    order: (clientId: number, warehouseId: number, items: { product_id: number; quantity: number }[]) => Promise<{ id: number; number: string; total: number }>;
    status: (orderId: number, status: string, extra?: Record<string, unknown>) => Promise<import("@playwright/test").APIResponse>;
    json: <T>(res: import("@playwright/test").APIResponse) => Promise<T>;
    stock: (warehouseId: number, product: { id: number }) => Promise<{ quantity: number }>;
    clientRow: (id: number) => Promise<{ balance: number }>;
  },
  opts: { qty?: number; secondStop?: boolean } = {},
) {
  const qty = opts.qty ?? 4;
  const tag = make.tag();
  const day = "2099-06-15";
  const warehouse = await make.warehouse();
  const product = await make.product({ price: 10000 });
  await make.stockIn(warehouse.id, product.id, opts.secondStop ? 40 : 20);
  const client = await make.client({ name: `E2E ots ${tag}` });
  const courier = await make.user("courier");
  const order = await make.order(client.id, warehouse.id, [{ product_id: product.id, quantity: qty }]);
  expect((await make.status(order.id, "confirmed")).status()).toBe(200);
  expect((await make.status(order.id, "shipped", { courier_id: courier.id })).status()).toBe(200);

  const deliveryIds: number[] = [];
  const deliveries = await make.json<{ items: { id: number; order_id: number }[] }>(
    await api.get(`deliveries?q=${encodeURIComponent(order.number)}&limit=20`),
  );
  const first = deliveries.items.find((row) => row.order_id === order.id);
  expect(first).toBeTruthy();
  deliveryIds.push(first!.id);

  let orderB: { id: number; number: string } | null = null;
  if (opts.secondStop) {
    const clientB = await make.client({ name: `E2E otsB ${tag}` });
    orderB = await make.order(clientB.id, warehouse.id, [{ product_id: product.id, quantity: 1 }]);
    expect((await make.status(orderB.id, "confirmed")).status()).toBe(200);
    expect((await make.status(orderB.id, "shipped", { courier_id: courier.id })).status()).toBe(200);
    const more = await make.json<{ items: { id: number; order_id: number }[] }>(
      await api.get(`deliveries?q=${encodeURIComponent(orderB.number)}&limit=20`),
    );
    const second = more.items.find((row) => row.order_id === orderB!.id);
    expect(second).toBeTruthy();
    deliveryIds.push(second!.id);
  }

  const trip = await make.json<{
    id: number;
    status: string;
    courier_id: number;
    stops: { id: number; delivery_id: number; status: string; order_id: number }[];
  }>(
    await api.post("trips", {
      data: { trip_date: day, courier_id: courier.id, warehouse_id: warehouse.id, delivery_ids: deliveryIds },
    }),
  );
  const started = await make.json<{ id: number; status: string; stops: { id: number; status: string; order_id: number; client_request_id?: string | null }[] }>(
    await api.post(`trips/${trip.id}/start`, { data: {} }),
  );
  expect(started.status).toBe("on_route");
  const stop = started.stops.find((s) => s.order_id === order.id) ?? started.stops[0];
  expect(stop).toBeTruthy();
  return { warehouse, product, client, courier, order, trip: started, stop, orderB };
}

test.describe("API · offline trip stop sync", () => {
  test("[API-OTS][S1] the same client_request_id completes one stop once", async ({ api, make }) => {
    const scene = await startedTrip(api, make, { secondStop: true });
    const rid = requestId(make.tag());
    const body = { result: "done", client_request_id: rid };

    const first = await api.post(`trips/${scene.trip.id}/stops/${scene.stop.id}/complete`, { data: body });
    expect(first.status()).toBe(200);
    const created = await make.json<{
      id: number;
      status: string;
      stops: { id: number; status: string; client_request_id: string | null; order_id: number }[];
    }>(first);
    const doneStop = created.stops.find((s) => s.id === scene.stop.id)!;
    expect(doneStop).toMatchObject({ status: "done", client_request_id: rid });
    expect((await make.json<{ status: string }>(await api.get(`orders/${scene.order.id}`))).status).toBe("delivered");
    const stockAfter = await make.stock(scene.warehouse.id, scene.product);
    const balanceAfter = Number((await make.clientRow(scene.client.id)).balance);

    const second = await api.post(`trips/${scene.trip.id}/stops/${scene.stop.id}/complete`, { data: body });
    expect(second.status()).toBe(200);
    const replay = await make.json<{
      id: number;
      stops: { id: number; status: string; client_request_id: string | null }[];
    }>(second);
    expect(replay.id).toBe(created.id);
    expect(replay.stops.find((s) => s.id === scene.stop.id)).toMatchObject({ status: "done", client_request_id: rid });
    expect(replay.stops.filter((s) => s.status === "done")).toHaveLength(1);
    expect((await make.json<{ status: string }>(await api.get(`orders/${scene.order.id}`))).status).toBe("delivered");
    expect(await make.stock(scene.warehouse.id, scene.product)).toEqual(stockAfter);
    expect(Number((await make.clientRow(scene.client.id)).balance)).toBe(balanceAfter);
  });

  test("[API-OTS][S2] failed+restock once; replay does not restock again", async ({ api, make }) => {
    const scene = await startedTrip(api, make, { qty: 4 });
    expect((await make.stock(scene.warehouse.id, scene.product)).quantity).toBe(16);
    expect(Number((await make.clientRow(scene.client.id)).balance)).toBe(40000);

    const rid = requestId(make.tag());
    const body = { result: "failed", restock: true, note: "yo'q", client_request_id: rid };
    const first = await api.post(`trips/${scene.trip.id}/stops/${scene.stop.id}/complete`, { data: body });
    expect(first.status()).toBe(200);
    const created = await make.json<{
      status: string;
      stops: { id: number; status: string; client_request_id: string | null }[];
    }>(first);
    expect(created.status).toBe("done");
    expect(created.stops.find((s) => s.id === scene.stop.id)).toMatchObject({ status: "failed", client_request_id: rid });
    expect((await make.json<{ status: string }>(await api.get(`orders/${scene.order.id}`))).status).toBe("returned");
    expect((await make.stock(scene.warehouse.id, scene.product)).quantity).toBe(20);
    expect(Number((await make.clientRow(scene.client.id)).balance)).toBe(0);

    const second = await api.post(`trips/${scene.trip.id}/stops/${scene.stop.id}/complete`, { data: body });
    expect(second.status()).toBe(200);
    const replay = await make.json<{
      status: string;
      stops: { id: number; status: string }[];
    }>(second);
    expect(replay.status).toBe("done");
    expect(replay.stops.find((s) => s.id === scene.stop.id)?.status).toBe("failed");
    expect((await make.json<{ status: string }>(await api.get(`orders/${scene.order.id}`))).status).toBe("returned");
    expect((await make.stock(scene.warehouse.id, scene.product)).quantity).toBe(20);
    expect(Number((await make.clientRow(scene.client.id)).balance)).toBe(0);

    const moves = await make.json<{ items: { idempotency_key: string | null }[] }>(
      await api.get(`stock/movements?warehouse_id=${scene.warehouse.id}&status=in&limit=20`),
    );
    expect(moves.items.filter((row) => row.idempotency_key === `restock:${scene.order.id}:${scene.product.id}`)).toHaveLength(1);
  });

  test("[API-OTS][S3] guest 401; other courier 403; missing stop 404", async ({ api, apiAs, make, playwright, baseURL }) => {
    const scene = await startedTrip(api, make, { secondStop: true });

    const guest = await apiAs(null);
    expect(
      (
        await guest.post(`trips/${scene.trip.id}/stops/${scene.stop.id}/complete`, {
          data: { result: "done", client_request_id: requestId(`g-${make.tag()}`) },
        })
      ).status(),
    ).toBe(401);

    const other = await make.user("courier");
    const otherCtx = await playwright.request.newContext({
      baseURL: `${baseURL}/api/v1/`,
      extraHTTPHeaders: { "x-lang": "uz" },
    });
    expect((await otherCtx.post("auth/login", { data: { username: other.username, password: other.password } })).status()).toBe(200);
    expect(
      (
        await otherCtx.post(`trips/${scene.trip.id}/stops/${scene.stop.id}/complete`, {
          data: { result: "done", client_request_id: requestId(`x-${make.tag()}`) },
        })
      ).status(),
    ).toBe(403);
    await otherCtx.dispose();

    expect((await api.post(`trips/${scene.trip.id}/stops/99999999/complete`, { data: { result: "done" } })).status()).toBe(404);
    expect((await api.post(`trips/${scene.trip.id}/stops/0/complete`, { data: { result: "done" } })).status()).toBe(422);
    expect((await make.json<{ status: string }>(await api.get(`orders/${scene.order.id}`))).status).toBe("shipped");
  });
});
