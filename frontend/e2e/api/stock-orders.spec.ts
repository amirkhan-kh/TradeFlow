import type { APIRequestContext } from "@playwright/test";
import { expect, test } from "../fixtures";
import type { Factory } from "../factories";

test.describe("API · stock and orders invariants", () => {
  test("[API-STK][S1] kirim: quantity +N and `in` movement", async ({ api, make }) => {
    const { warehouse, product } = await make.scene(0);
    await make.stockIn(warehouse.id, product.id, 25);
    expect(await make.stock(warehouse.id, product)).toMatchObject({ quantity: 25, reserved: 0 });
    const moves = await make.json<{ items: { type: string; quantity: number; product_id: number }[] }>(await api.get(`stock/movements?warehouse_id=${warehouse.id}&limit=10`));
    expect(moves.items.find((m) => m.product_id === product.id)).toMatchObject({ type: "in", quantity: 25 });
  });

  test("[API-STK][S2] idempotency key: retried move is applied once; chiqim of everything → 0", async ({ api, make }) => {
    const { warehouse, product } = await make.scene(0);
    const body = { type: "in", warehouse_id: warehouse.id, product_id: product.id, quantity: 7, idempotency_key: make.tag("idem-") };
    await Promise.all([api.post("stock/movements", { data: body }), api.post("stock/movements", { data: body })]);
    await api.post("stock/movements", { data: body });
    expect((await make.stock(warehouse.id, product)).quantity).toBe(7);
    const out = await api.post("stock/movements", { data: { type: "out", warehouse_id: warehouse.id, product_id: product.id, quantity: 7 } });
    expect(out.status()).toBe(201);
    expect((await make.stock(warehouse.id, product)).quantity).toBe(0);
  });

  test("[API-STK][S3] stock never negative: chiqim > free → 409; same-warehouse transfer → 422; qty 0 → 422", async ({ api, make }) => {
    const { warehouse, product } = await make.scene(5);
    const out = await api.post("stock/movements", { data: { type: "out", warehouse_id: warehouse.id, product_id: product.id, quantity: 6 } });
    expect(out.status()).toBe(409);
    const same = await api.post("stock/movements", { data: { type: "transfer", warehouse_id: warehouse.id, to_warehouse_id: warehouse.id, product_id: product.id, quantity: 1 } });
    expect(same.status()).toBe(422);
    const zero = await api.post("stock/movements", { data: { type: "in", warehouse_id: warehouse.id, product_id: product.id, quantity: 0 } });
    expect(zero.status()).toBe(422);
    expect((await make.stock(warehouse.id, product)).quantity).toBe(5);
  });

  test("[API-STK][S1] transfer: A −N, B +N", async ({ api, make }) => {
    const { warehouse: a, product } = await make.scene(10);
    const b = await make.warehouse();
    const res = await api.post("stock/movements", { data: { type: "transfer", warehouse_id: a.id, to_warehouse_id: b.id, product_id: product.id, quantity: 4 } });
    expect(res.status()).toBe(201);
    expect((await make.stock(a.id, product)).quantity).toBe(6);
    expect((await make.stock(b.id, product)).quantity).toBe(4);
  });

  test("[API-ORD][S1] full lifecycle: reserve → ship consumes stock, debt grows, delivery created → delivered", async ({ api, make }) => {
    const { warehouse, product, client } = await make.scene(20, 15000);
    const order = await make.order(client.id, warehouse.id, [{ product_id: product.id, quantity: 4 }], 10);
    expect(order).toMatchObject({ status: "new", total: 54000 });

    expect((await make.status(order.id, "confirmed")).status()).toBe(200);
    expect(await make.stock(warehouse.id, product)).toMatchObject({ quantity: 20, reserved: 4 });

    const courier = (await make.json<{ items: { id: number }[] }>(await api.get("users?role=courier"))).items[0];
    expect((await make.status(order.id, "shipped", { courier_id: courier.id, vehicle: "01 A 777 AA" })).status()).toBe(200);
    expect(await make.stock(warehouse.id, product)).toMatchObject({ quantity: 16, reserved: 0 });
    expect((await make.clientRow(client.id)).balance).toBe(54000);

    const deliveries = await make.json<{ items: { order_id: number; status: string; courier_id: number }[] }>(await api.get(`deliveries?q=${order.number}`));
    expect(deliveries.items[0]).toMatchObject({ order_id: order.id, status: "pending", courier_id: courier.id });

    expect((await make.status(order.id, "delivered")).status()).toBe(200);
    const done = await make.json<{ status: string; delivery_status: string }>(await api.get(`orders/${order.id}`));
    expect(done).toMatchObject({ status: "delivered", delivery_status: "delivered" });
  });

  test("[API-ORD][S2] cancel from confirmed releases the reserve; same product twice sums up", async ({ make }) => {
    const { warehouse, product, client } = await make.scene(10);
    const order = await make.order(client.id, warehouse.id, [
      { product_id: product.id, quantity: 3 },
      { product_id: product.id, quantity: 2 },
    ]);
    expect(order.total).toBe(50000);
    await make.status(order.id, "confirmed");
    expect((await make.stock(warehouse.id, product)).reserved).toBe(5);
    expect((await make.status(order.id, "cancelled")).status()).toBe(200);
    expect(await make.stock(warehouse.id, product)).toMatchObject({ quantity: 10, reserved: 0 });
  });

  test("[API-ORD][S3] state machine: illegal transitions → 409, nothing changes", async ({ make }) => {
    const { warehouse, product, client } = await make.scene(10);
    const order = await make.order(client.id, warehouse.id, [{ product_id: product.id, quantity: 1 }]);
    expect((await make.status(order.id, "shipped")).status()).toBe(409);
    expect((await make.status(order.id, "delivered")).status()).toBe(409);
    await make.status(order.id, "cancelled");
    expect((await make.status(order.id, "confirmed")).status()).toBe(409);
    expect(await make.stock(warehouse.id, product)).toMatchObject({ quantity: 10, reserved: 0 });
    expect((await make.status(999999999, "confirmed")).status()).toBe(404);
  });

  test("[API-ORD][S3] confirm without enough stock → 409, status stays new", async ({ api, make }) => {
    const { warehouse, product, client } = await make.scene(3);
    const order = await make.order(client.id, warehouse.id, [{ product_id: product.id, quantity: 4 }]);
    const res = await make.status(order.id, "confirmed");
    expect(res.status()).toBe(409);
    expect((await (await api.get(`orders/${order.id}`)).json()).status).toBe("new");
    expect((await make.stock(warehouse.id, product)).reserved).toBe(0);
  });

  test("[API-ORD][S3] race: two parallel confirms competing for the same stock → exactly one wins", async ({ api, make }) => {
    const { warehouse, product, client } = await make.scene(5);
    const [a, b] = await Promise.all([
      make.order(client.id, warehouse.id, [{ product_id: product.id, quantity: 4 }]),
      make.order(client.id, warehouse.id, [{ product_id: product.id, quantity: 4 }]),
    ]);
    const codes = (await Promise.all([make.status(a.id, "confirmed"), make.status(b.id, "confirmed")])).map((r) => r.status()).sort();
    expect(codes).toEqual([200, 409]);
    const s = await make.stock(warehouse.id, product);
    expect(s.reserved).toBe(4);
    expect(s.reserved).toBeLessThanOrEqual(s.quantity);
    const statuses = await Promise.all([a, b].map(async (o) => (await (await api.get(`orders/${o.id}`)).json()).status));
    expect(statuses.sort()).toEqual(["confirmed", "new"]);
  });

  test("[API-ORD][S3] credit limit: balance + total == limit allowed, over limit → 409", async ({ api, make }) => {
    const { warehouse, product, client } = await make.scene(50, 10000, 30000);
    const exact = await api.post("orders", { data: { client_id: client.id, warehouse_id: warehouse.id, items: [{ product_id: product.id, quantity: 3 }] } });
    expect(exact.status()).toBe(201);
    const order = await exact.json();
    await make.status(order.id, "confirmed");
    await make.status(order.id, "shipped");
    expect((await make.clientRow(client.id)).balance).toBe(30000);
    const over = await api.post("orders", { data: { client_id: client.id, warehouse_id: warehouse.id, items: [{ product_id: product.id, quantity: 1 }] } });
    expect(over.status()).toBe(409);
    expect((await over.json()).error).toMatch(/kredit limiti/i);
  });

  test("[API-ORD][S1] fail + restock: stock returns, debt drops to 0, no payment row", async ({ api, make }) => {
    const shipped = await shipOrder(api, make, 4);
    const fail = await api.patch(`deliveries/${shipped.deliveryId}`, {
      data: { status: "failed", restock: true, note: "Mijoz qabul qilmadi" },
    });
    expect(fail.status()).toBe(200);
    expect(await make.stock(shipped.warehouse.id, shipped.product)).toMatchObject({ quantity: 20, reserved: 0 });
    expect((await make.clientRow(shipped.client.id)).balance).toBe(0);
    const order = await make.json<{ status: string }>(await api.get(`orders/${shipped.order.id}`));
    expect(order.status).toBe("returned");
    const delivery = await make.json<{ items: { status: string; order_id: number }[] }>(await api.get(`deliveries?q=${shipped.order.number}`));
    expect(delivery.items.filter((d) => d.order_id === shipped.order.id)).toEqual([expect.objectContaining({ status: "failed" })]);
    const moves = await make.json<{ items: { type: string; product_id: number; reference: string; idempotency_key: string }[] }>(
      await api.get(`stock/movements?warehouse_id=${shipped.warehouse.id}&status=in&limit=20`),
    );
    expect(moves.items.filter((m) => m.product_id === shipped.product.id && m.reference === shipped.order.number)).toEqual([
      expect.objectContaining({ type: "in", idempotency_key: `restock:${shipped.order.id}:${shipped.product.id}` }),
    ]);
    const pays = await make.json<{ items: { order_id: number | null }[] }>(await api.get(`payments?q=${encodeURIComponent(shipped.client.name)}`));
    expect(pays.items.filter((p) => p.order_id === shipped.order.id)).toHaveLength(0);
  });

  test("[API-ORD][S2] payment then restock keeps the payment as credit", async ({ api, make }) => {
    const shipped = await shipOrder(api, make, 2);
    const pay = await api.post("payments", {
      data: { client_id: shipped.client.id, order_id: shipped.order.id, amount: 5000, method: "cash" },
    });
    expect(pay.status()).toBe(201);
    expect((await make.clientRow(shipped.client.id)).balance).toBe(15000);
    const fail = await api.patch(`deliveries/${shipped.deliveryId}`, { data: { status: "failed", restock: true, note: "qaytdi" } });
    expect(fail.status()).toBe(200);
    expect((await make.clientRow(shipped.client.id)).balance).toBe(-5000);
    expect(await make.stock(shipped.warehouse.id, shipped.product)).toMatchObject({ quantity: 20, reserved: 0 });
    const pays = await make.json<{ items: { id: number; order_id: number | null; amount: number }[] }>(
      await api.get(`payments?q=${encodeURIComponent(shipped.client.name)}`),
    );
    expect(pays.items.filter((p) => p.order_id === shipped.order.id)).toEqual([expect.objectContaining({ amount: 5000 })]);
  });

  test("[API-ORD][S3] second restock is a no-op; delivered and plain fail do not return stock", async ({ api, make }) => {
    const again = await shipOrder(api, make, 4);
    expect((await api.patch(`deliveries/${again.deliveryId}`, { data: { status: "failed", restock: true } })).status()).toBe(200);
    expect((await api.patch(`deliveries/${again.deliveryId}`, { data: { status: "failed", restock: true } })).status()).toBe(200);
    expect(await make.stock(again.warehouse.id, again.product)).toMatchObject({ quantity: 20, reserved: 0 });
    expect((await make.clientRow(again.client.id)).balance).toBe(0);
    const ins = await make.json<{ items: { product_id: number; idempotency_key: string | null }[] }>(
      await api.get(`stock/movements?warehouse_id=${again.warehouse.id}&status=in&limit=30`),
    );
    expect(ins.items.filter((m) => m.idempotency_key === `restock:${again.order.id}:${again.product.id}`)).toHaveLength(1);

    const done = await shipOrder(api, make, 4);
    expect((await make.status(done.order.id, "delivered")).status()).toBe(200);
    const late = await api.patch(`deliveries/${done.deliveryId}`, { data: { status: "failed", restock: true } });
    expect(late.status()).toBe(409);
    expect(await make.stock(done.warehouse.id, done.product)).toMatchObject({ quantity: 16, reserved: 0 });
    expect((await make.clientRow(done.client.id)).balance).toBe(40000);

    const plain = await shipOrder(api, make, 4);
    expect((await api.patch(`deliveries/${plain.deliveryId}`, { data: { status: "failed", restock: false, note: "yo'q" } })).status()).toBe(200);
    expect((await make.json<{ status: string }>(await api.get(`orders/${plain.order.id}`))).status).toBe("shipped");
    expect(await make.stock(plain.warehouse.id, plain.product)).toMatchObject({ quantity: 16, reserved: 0 });
    expect((await make.clientRow(plain.client.id)).balance).toBe(40000);
    expect((await api.patch(`deliveries/${plain.deliveryId}`, { data: { status: "failed", restock: true } })).status()).toBe(200);
    expect((await make.json<{ status: string }>(await api.get(`orders/${plain.order.id}`))).status).toBe("returned");
    expect(await make.stock(plain.warehouse.id, plain.product)).toMatchObject({ quantity: 20, reserved: 0 });
    expect((await make.clientRow(plain.client.id)).balance).toBe(0);
  });

  test("[API-ORD][S3] validation: discount 51, no items, qty 0, unknown product → 4xx", async ({ api, make }) => {
    const { warehouse, product, client } = await make.scene(5);
    const base = { client_id: client.id, warehouse_id: warehouse.id };
    expect((await api.post("orders", { data: { ...base, discount_pct: 51, items: [{ product_id: product.id, quantity: 1 }] } })).status()).toBe(422);
    expect((await api.post("orders", { data: { ...base, items: [] } })).status()).toBe(422);
    expect((await api.post("orders", { data: { ...base, items: [{ product_id: product.id, quantity: 0 }] } })).status()).toBe(422);
    const unknown = await api.post("orders", { data: { ...base, items: [{ product_id: 999999999, quantity: 1 }] } });
    expect([404, 409, 422]).toContain(unknown.status());
  });
});

async function shipOrder(api: APIRequestContext, make: Factory, quantity: number) {
  const { warehouse, product, client } = await make.scene(20, 10000);
  const order = await make.order(client.id, warehouse.id, [{ product_id: product.id, quantity }]);
  expect((await make.status(order.id, "confirmed")).status()).toBe(200);
  const courier = (await make.json<{ items: { id: number }[] }>(await api.get("users?role=courier"))).items[0];
  expect((await make.status(order.id, "shipped", { courier_id: courier.id })).status()).toBe(200);
  const deliveries = await make.json<{ items: { id: number; order_id: number }[] }>(
    await api.get(`deliveries?q=${encodeURIComponent(order.number)}`),
  );
  const delivery = deliveries.items.find((d) => d.order_id === order.id);
  expect(delivery).toBeTruthy();
  return {
    warehouse,
    product,
    client: client as { id: number; name: string },
    order,
    deliveryId: delivery!.id,
  };
}
