import { expect, test } from "../fixtures";
import type { Factory } from "../factories";
import type { APIRequestContext } from "@playwright/test";

async function dayBeforeOldestLate(api: APIRequestContext, make: Factory) {
  const insights = await make.json<{ agents: { key: string; findings: { detail: string }[] }[] }>(await api.get("insights"));
  const logistics = insights.agents.find((a) => a.key === "logistics");
  const dates = (logistics?.findings ?? [])
    .map((f) => f.detail.match(/\d{4}-\d{2}-\d{2}/)?.[0])
    .filter((d): d is string => Boolean(d))
    .sort();
  if (!dates[0]) return "1990-01-01";
  const [y, m, day] = dates[0].split("-").map(Number);
  const prev = new Date(Date.UTC(y, m - 1, day));
  prev.setUTCDate(prev.getUTCDate() - 1);
  return prev.toISOString().slice(0, 10);
}

async function lateDelivery(api: APIRequestContext, make: Factory, scheduled_at: string) {
  const scene = await make.scene(8, 10000);
  const order = await make.order(scene.client.id, scene.warehouse.id, [{ product_id: scene.product.id, quantity: 2 }]);
  expect((await make.status(order.id, "confirmed")).status()).toBe(200);
  const from = await make.user("courier");
  const to = await make.user("courier");
  expect((await make.status(order.id, "shipped", { courier_id: from.id, vehicle: "01 A 100 AA" })).status()).toBe(200);
  const list = await make.json<{ items: { id: number; order_id: number; courier_id: number }[] }>(
    await api.get(`deliveries?q=${encodeURIComponent(order.number)}`),
  );
  const delivery = list.items.find((d) => d.order_id === order.id);
  expect(delivery?.courier_id).toBe(from.id);
  expect((await api.patch(`deliveries/${delivery!.id}`, { data: { scheduled_at } })).status()).toBe(200);
  return { ...scene, order, from, to, deliveryId: delivery!.id };
}

test.describe("API · logistics insight writes", () => {
  test("[API-LOG][S1] assign moves the courier, then a draft trip holds that delivery", async ({ api, make }) => {
    const { warehouse, product, order, from, to, deliveryId } = await lateDelivery(api, make, "2000-01-01");
    const before = await make.stock(warehouse.id, product);

    const assigned = await make.json<{ delivery: { id: number; courier_id: number; status: string }; href: string }>(
      await api.post("insights/actions", {
        data: { agent: "logistics", type: "assign_courier", delivery_id: deliveryId, courier_id: to.id },
      }),
    );
    expect(assigned.delivery).toMatchObject({ id: deliveryId, courier_id: to.id, status: "pending" });
    expect(assigned.href).toContain("/dashboard/deliveries");

    const again = await api.post("insights/actions", {
      data: { agent: "logistics", type: "assign_courier", delivery_id: deliveryId, courier_id: to.id },
    });
    expect(again.status()).toBe(409);

    const drafted = await make.json<{ trip: { id: number; status: string; stops: { delivery_id: number }[] }; href: string }>(
      await api.post("insights/actions", {
        data: { agent: "logistics", type: "draft_trip", delivery_ids: [deliveryId], courier_id: to.id },
      }),
    );
    expect(drafted.trip.status).toBe("draft");
    expect(drafted.trip.stops.map((s) => s.delivery_id)).toEqual([deliveryId]);
    expect(drafted.href).toBe(`/dashboard/trips/${drafted.trip.id}`);

    expect((await api.post("insights/actions", { data: { agent: "logistics", type: "draft_trip", delivery_ids: [deliveryId], courier_id: to.id } })).status()).toBe(409);
    expect(
      (await api.post("insights/actions", { data: { agent: "logistics", type: "assign_courier", delivery_id: deliveryId, courier_id: from.id } })).status(),
    ).toBe(409);

    expect(await make.stock(warehouse.id, product)).toMatchObject(before);
    expect((await make.json<{ status: string }>(await api.get(`orders/${order.id}`))).status).toBe("shipped");
  });

  test("[API-LOG][S2] the late card names the next courier, and a manager may draft without one", async ({ api, apiAs, make }) => {
    test.setTimeout(90_000);
    const when = await dayBeforeOldestLate(api, make);
    const { order, from, to, deliveryId, warehouse } = await lateDelivery(api, make, when);
    const insights = await make.json<{
      agents: { key: string; findings: { key: string; action: { type: string; delivery_id?: number; courier_id?: number; delivery_ids?: number[]; warehouse_id?: number | null } | null }[] }[];
    }>(await api.get("insights"));
    const row = insights.agents.find((a) => a.key === "logistics")?.findings.find((f) => f.key === `log-late-row-${deliveryId}`);
    expect(row?.action).toMatchObject({ type: "assign_courier", delivery_id: deliveryId });
    expect(row!.action!.courier_id).not.toBe(from.id);

    const picked = await make.json<{ delivery: { courier_id: number; status: string } }>(
      await api.post("insights/actions", { data: { agent: "logistics", type: "assign_courier", delivery_id: deliveryId } }),
    );
    expect(picked.delivery).toMatchObject({ courier_id: row!.action!.courier_id, status: "pending" });

    const chat = await api.post("agents/chat", {
      data: { agent: "logistics", messages: [{ role: "user", content: "Nechta yetkazish kechikmoqda?" }] },
    });
    if (chat.status() !== 503) {
      expect(chat.status()).toBe(200);
      const body = await make.json<{ agent: string; actions?: { type: string; delivery_id?: number }[] }>(chat);
      expect(body.agent).toBe("logistics");
      expect(body.actions?.some((a) => a.type === "assign_courier" && a.delivery_id === deliveryId)).toBe(true);
    }

    const manager = await apiAs("manager");
    const drafted = await make.json<{ trip: { status: string; warehouse_id: number | null; stops: unknown[] } }>(
      await manager.post("insights/actions", {
        data: { agent: "logistics", type: "draft_trip", delivery_ids: [deliveryId], courier_id: to.id, warehouse_id: warehouse.id },
      }),
    );
    expect(drafted.trip.status).toBe("draft");
    expect(drafted.trip.warehouse_id).toBe(warehouse.id);
    expect(drafted.trip.stops).toHaveLength(1);
  });

  test("[API-LOG][S3] bad role, bad body and a closed delivery are refused", async ({ api, apiAs, make }) => {
    const { deliveryId } = await lateDelivery(api, make, "2000-01-02");
    const agentUser = await make.user("agent");
    const [auditor, courier, agent, guest] = await Promise.all([
      apiAs("auditor1"),
      apiAs("courier1"),
      apiAs("agent1"),
      apiAs(null),
    ]);
    const body = { agent: "logistics", type: "assign_courier", delivery_id: deliveryId };
    expect((await auditor.post("insights/actions", { data: body })).status()).toBe(403);
    expect((await courier.post("insights/actions", { data: body })).status()).toBe(403);
    expect((await agent.post("insights/actions", { data: body })).status()).toBe(403);
    expect((await guest.post("insights/actions", { data: body })).status()).toBe(401);

    expect((await api.post("insights/actions", { data: { agent: "logistics", type: "draft_trip", delivery_ids: [] } })).status()).toBe(422);
    expect((await api.post("insights/actions", { data: { agent: "logistics", type: "draft_trip", delivery_ids: [deliveryId, deliveryId] } })).status()).toBe(422);
    expect((await api.post("insights/actions", { data: { agent: "logistics", type: "draft_trip", delivery_ids: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13] } })).status()).toBe(422);
    expect((await api.post("insights/actions", { data: { agent: "logistics", type: "assign_courier", delivery_id: deliveryId, courier_id: agentUser.id } })).status()).toBe(422);
    expect((await api.post("insights/actions", { data: { agent: "logistics", type: "assign_courier", delivery_id: 999999999 } })).status()).toBe(404);

    expect((await api.patch(`deliveries/${deliveryId}`, { data: { status: "failed", note: "yo'q" } })).status()).toBe(200);
    const failed = await api.post("insights/actions", { data: { agent: "logistics", type: "assign_courier", delivery_id: deliveryId, courier_id: agentUser.id } });
    expect(failed.status()).toBe(409);
  });
});
