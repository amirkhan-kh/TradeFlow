import type { APIRequestContext } from "@playwright/test";
import { Factory } from "../factories";
import { expect, test } from "../fixtures";

/** Two shipped orders on one courier become a draft trip. */
async function draftTrip(api: APIRequestContext, make: Factory, coords: boolean) {
  const tag = make.tag();
  const day = "2099-01-15";
  const warehouse = await make.warehouse();
  const product = await make.product({ price: 10000 });
  await make.stockIn(warehouse.id, product.id, 20);
  const geo = coords ? { lat: 41.32, lng: 69.28 } : {};
  const geoB = coords ? { lat: 41.4, lng: 69.4 } : {};
  const clientA = await make.client({ name: `E2E A ${tag}`, ...geo });
  const clientB = await make.client({ name: `E2E B ${tag}`, ...geoB });
  const courier = await make.user("courier");
  const orderA = await make.order(clientA.id, warehouse.id, [{ product_id: product.id, quantity: 1 }]);
  const orderB = await make.order(clientB.id, warehouse.id, [{ product_id: product.id, quantity: 1 }]);
  expect((await make.status(orderA.id, "confirmed")).status()).toBe(200);
  expect((await make.status(orderB.id, "confirmed")).status()).toBe(200);
  expect((await make.status(orderA.id, "shipped", { courier_id: courier.id })).status()).toBe(200);
  expect((await make.status(orderB.id, "shipped", { courier_id: courier.id })).status()).toBe(200);
  const deliveries = await make.json<{ items: { id: number; order_id: number }[] }>(await api.get(`deliveries?q=${tag}&limit=20`));
  const ids = deliveries.items.filter((d) => d.order_id === orderA.id || d.order_id === orderB.id).map((d) => d.id);
  expect(ids).toHaveLength(2);
  const trip = await make.json<{ id: number; stops: { id: number }[] }>(
    await api.post("trips", { data: { trip_date: day, courier_id: courier.id, warehouse_id: warehouse.id, delivery_ids: ids } }),
  );
  return trip;
}

test.describe("API · route preview in chat", () => {
  test("[API-RTE][S1] chat previews a trip and leaves the stop order", async ({ api, make }) => {
    const trip = await draftTrip(api, make, true);
    const before = trip.stops.map((s) => s.id);
    const reply = await make.json<{ agent: string; reply: string }>(
      await api.post("agents/chat", {
        data: { agent: "logistics", messages: [{ role: "user", content: "Reys marshrutini optimallashtir" }] },
      }),
    );
    expect(reply.agent).toBe("logistics");
    expect(reply.reply).toContain(String(trip.id));
    const after = await make.json<{ stops: { id: number }[] }>(await api.get(`trips/${trip.id}`));
    expect(after.stops.map((s) => s.id)).toEqual(before);
  });

  test("[API-RTE][S2] a trip without coordinates still answers and does not reorder", async ({ api, make }) => {
    const trip = await draftTrip(api, make, false);
    const before = trip.stops.map((s) => s.id);
    const res = await api.post("agents/chat", {
      data: { agent: "auto", messages: [{ role: "user", content: "Bu reys marshrutini optimizatsiya qil" }] },
    });
    expect(res.status()).toBe(200);
    const after = await make.json<{ stops: { id: number }[] }>(await api.get(`trips/${trip.id}`));
    expect(after.stops.map((s) => s.id)).toEqual(before);
  });

  test("[API-RTE][S3] a courier, a guest and an empty question do not preview", async ({ api, apiAs }) => {
    const courier = await apiAs("courier1");
    expect((await courier.post("agents/chat", { data: { agent: "logistics", messages: [{ role: "user", content: "Reys" }] } })).status()).toBe(403);
    const guest = await apiAs(null);
    expect((await guest.post("agents/chat", { data: { agent: "logistics", messages: [{ role: "user", content: "Reys" }] } })).status()).toBe(401);
    expect((await api.post("agents/chat", { data: { agent: "logistics", messages: [] } })).status()).toBe(422);
  });
});
