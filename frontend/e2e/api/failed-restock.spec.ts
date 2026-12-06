import { expect, test } from "../fixtures";

async function ship(api: { get: (path: string) => Promise<import("@playwright/test").APIResponse>; post: (path: string, init: { data: unknown }) => Promise<import("@playwright/test").APIResponse> }, make: {
  scene: (qty?: number, price?: number) => Promise<{ warehouse: { id: number }; product: { id: number; sku?: unknown }; client: { id: number } }>;
  order: (clientId: number, warehouseId: number, items: { product_id: number; quantity: number }[]) => Promise<{ id: number; number: string }>;
  status: (orderId: number, status: string, extra?: Record<string, unknown>) => Promise<import("@playwright/test").APIResponse>;
  json: <T>(res: import("@playwright/test").APIResponse) => Promise<T>;
  stock: (warehouseId: number, product: { id: number }) => Promise<{ quantity: number }>;
  clientRow: (id: number) => Promise<{ balance: number }>;
}) {
  const { warehouse, product, client } = await make.scene(20, 10000);
  const order = await make.order(client.id, warehouse.id, [{ product_id: product.id, quantity: 4 }]);
  expect((await make.status(order.id, "confirmed")).status()).toBe(200);
  expect((await make.status(order.id, "shipped")).status()).toBe(200);
  const deliveries = await make.json<{ items: { id: number; order_id: number }[] }>(await api.get(`deliveries?q=${encodeURIComponent(order.number)}`));
  const delivery = deliveries.items.find((row) => row.order_id === order.id);
  expect(delivery).toBeTruthy();
  return { warehouse, product, client, order, deliveryId: delivery!.id };
}

test.describe("API · failed delivery restock button", () => {
  test("[API-FLR][S1] a failed sale returns stock and debt once", async ({ api, make }) => {
    const shipped = await ship(api, make);
    expect((await api.patch(`deliveries/${shipped.deliveryId}`, { data: { status: "failed", note: "qabul qilmadi" } })).status()).toBe(200);
    expect((await make.stock(shipped.warehouse.id, shipped.product)).quantity).toBe(16);
    expect(Number((await make.clientRow(shipped.client.id)).balance)).toBe(40000);

    const body = { agent: "logistics", type: "restock_failed", delivery_id: shipped.deliveryId };
    const first = await make.json<{ order: { id: number; status: string }; href: string }>(await api.post("insights/actions", { data: body }));
    expect(first.href).toBe("/dashboard/deliveries?status=failed");
    expect(first.order).toMatchObject({ id: shipped.order.id, status: "returned" });
    expect((await make.stock(shipped.warehouse.id, shipped.product)).quantity).toBe(20);
    expect(Number((await make.clientRow(shipped.client.id)).balance)).toBe(0);

    const second = await make.json<{ order: { status: string } }>(await api.post("insights/actions", { data: body }));
    expect(second.order.status).toBe("returned");
    expect((await make.stock(shipped.warehouse.id, shipped.product)).quantity).toBe(20);
    expect(Number((await make.clientRow(shipped.client.id)).balance)).toBe(0);
    const moves = await make.json<{ items: { idempotency_key: string | null }[] }>(
      await api.get(`stock/movements?warehouse_id=${shipped.warehouse.id}&status=in&limit=20`),
    );
    expect(moves.items.filter((row) => row.idempotency_key === `restock:${shipped.order.id}:${shipped.product.id}`)).toHaveLength(1);
  });

  test("[API-FLR][S2] an open delivery is not restocked", async ({ api, make }) => {
    const shipped = await ship(api, make);
    const open = await api.post("insights/actions", { data: { agent: "logistics", type: "restock_failed", delivery_id: shipped.deliveryId } });
    expect(open.status()).toBe(422);
    expect((await make.stock(shipped.warehouse.id, shipped.product)).quantity).toBe(16);
    expect(Number((await make.clientRow(shipped.client.id)).balance)).toBe(40000);
  });

  test("[API-FLR][S3] the wrong role, a missing delivery and a bad body write nothing", async ({ api, apiAs, make }) => {
    const shipped = await ship(api, make);
    expect((await api.patch(`deliveries/${shipped.deliveryId}`, { data: { status: "failed", note: "yo'q" } })).status()).toBe(200);
    const auditor = await apiAs("auditor1");
    expect((await auditor.post("insights/actions", { data: { agent: "logistics", type: "restock_failed", delivery_id: shipped.deliveryId } })).status()).toBe(403);
    expect((await api.post("insights/actions", { data: { agent: "logistics", type: "restock_failed", delivery_id: 99999999 } })).status()).toBe(404);
    expect((await api.post("insights/actions", { data: { agent: "logistics", type: "restock_failed" } })).status()).toBe(422);
    expect((await make.stock(shipped.warehouse.id, shipped.product)).quantity).toBe(16);
    expect(Number((await make.clientRow(shipped.client.id)).balance)).toBe(40000);
  });
});
