import { expect, test } from "../fixtures";

const PNG =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

test.describe("API · field foundation", () => {
  test("[API-FLD][S1] territory, geo, catalog, visit, GPS, photo, trip and optimize succeed", async ({ api, apiAs, make }) => {
    const tag = make.tag();
    const territory = await make.json<{ id: number; name: string }>(
      await api.post("territories", { data: { name: `E2E hudud ${tag}`, code: tag.slice(0, 12), active: true } }),
    );
    const warehouse = await make.json<{ id: number }>(
      await api.post("warehouses", {
        data: { code: `E${tag}`.slice(0, 20), name: `E2E ombor ${tag}`, city: "Toshkent", capacity: 100, lat: 41.31, lng: 69.24 },
      }),
    );
    const product = await make.product({ price: 10000 });
    await make.stockIn(warehouse.id, product.id, 20);

    const clientA = await make.json<{ id: number; lat: number }>(
      await api.post("clients", {
        data: { name: `E2E mijoz A ${tag}`, region: "Toshkent", segment: "B", credit_limit: 0, territory_id: territory.id, lat: 41.32, lng: 69.28 },
      }),
    );
    const clientB = await make.json<{ id: number }>(
      await api.post("clients", {
        data: { name: `E2E mijoz B ${tag}`, region: "Toshkent", segment: "B", credit_limit: 0, territory_id: territory.id, lat: 41.4, lng: 69.4 },
      }),
    );
    expect(clientA.lat).toBeCloseTo(41.32, 2);

    const company = await make.json<{ legal_name: string }>(await api.get("settings/company"));
    expect(company.legal_name.length).toBeGreaterThan(1);

    const channel = await make.json<{ id: number }>(
      await api.post("catalogs/client-channels", { data: { name: `E2E kanal ${tag}`, active: true } }),
    );
    expect(channel.id).toBeGreaterThan(0);
    const photoCat = await make.json<{ id: number }>(
      await api.post("catalogs/photo-report-categories", { data: { name: `E2E foto ${tag}`, active: true } }),
    );

    const agent = await apiAs("agent1");
    const me = await make.json<{ user: { id: number } }>(await agent.get("auth/me"));
    const day = new Date().toISOString().slice(0, 10);
    const planned = await make.json<{ items: { id: number }[] }>(
      await api.post("visits", { data: { agent_id: me.user.id, planned_at: day, client_ids: [clientA.id] } }),
    );
    const visitId = planned.items[0].id;
    const checked = await make.json<{ status: string; checkin_at: string | null }>(
      await agent.patch(`visits/${visitId}`, { data: { action: "checkin", lat: 41.32, lng: 69.28 } }),
    );
    expect(checked.status).toBe("planned");
    expect(checked.checkin_at).toBeTruthy();

    const ping = await agent.post("agents/location", { data: { lat: 41.32, lng: 69.28, accuracy_m: 12, battery_pct: 80, status: "online" } });
    expect(ping.status()).toBe(200);
    const pins = await make.json<{ items: { user_id: number }[] }>(await api.get("agents/locations"));
    expect(pins.items.some((row) => row.user_id === me.user.id)).toBe(true);

    const photo = await make.json<{ id: number }>(
      await api.post("photo-reports", {
        data: { visit_id: visitId, client_id: clientA.id, category_id: photoCat.id, image_base64: PNG, mime_type: "image/png" },
      }),
    );
    expect((await api.get(`photo-reports/${photo.id}/image`)).status()).toBe(200);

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

    const trip = await make.json<{ id: number; status: string }>(
      await api.post("trips", { data: { trip_date: day, courier_id: courier.id, warehouse_id: warehouse.id, delivery_ids: ids } }),
    );
    expect(trip.status).toBe("draft");
    const plan = await make.json<{ method: string; before: unknown[]; after: unknown[] }>(await api.post(`trips/${trip.id}/optimize`));
    expect(plan.method).toBe("nearest_neighbor_2opt");
    expect(plan.before).toHaveLength(2);
    expect(plan.after).toHaveLength(2);

    const dash = await make.json<{ field: { visits_plan_pct: number } }>(await api.get(`dashboard?date=${day}`));
    expect(dash.field.visits_plan_pct).toBeGreaterThanOrEqual(0);
  });

  test("[API-FLD][S3] a bad coordinate and a missing cookie do not write", async ({ api, apiAs, make }) => {
    const before = await make.json<{ total: number }>(await api.get("territories?limit=1"));
    expect((await api.post("territories", { data: { name: "A", active: true } })).status()).toBe(422);
    expect((await api.post("clients", { data: { name: `E2E geo ${make.tag()}`, region: "Toshkent", segment: "B", lat: 41.3 } })).status()).toBe(422);
    const after = await make.json<{ total: number }>(await api.get("territories?limit=1"));
    expect(after.total).toBe(before.total);
    const guest = await apiAs(null);
    expect((await guest.get("territories")).status()).toBe(401);
    expect((await guest.post("agents/location", { data: { lat: 1, lng: 1 } })).status()).toBe(401);
  });
});
