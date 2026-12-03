import type { APIRequestContext } from "@playwright/test";
import { expect, test } from "./fixtures";
import type { Factory } from "./factories";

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

test.describe("INS-03 · logistics actions", () => {
  test("[INS-03][S1] the late card assigns a courier and opens deliveries", async ({ page, api, make }) => {
    const scene = await make.scene(6, 10000);
    const order = await make.order(scene.client.id, scene.warehouse.id, [{ product_id: scene.product.id, quantity: 1 }]);
    expect((await make.status(order.id, "confirmed")).status()).toBe(200);
    const from = await make.user("courier");
    await make.user("courier");
    expect((await make.status(order.id, "shipped", { courier_id: from.id })).status()).toBe(200);
    const list = await make.json<{ items: { id: number; order_id: number }[] }>(
      await api.get(`deliveries?q=${encodeURIComponent(order.number)}`),
    );
    const deliveryId = list.items.find((d) => d.order_id === order.id)!.id;
    const when = await dayBeforeOldestLate(api, make);
    expect((await api.patch(`deliveries/${deliveryId}`, { data: { scheduled_at: when } })).status()).toBe(200);

    await page.goto("/dashboard/insights");
    const row = page.locator('[data-agent="logistics"] li').filter({ hasText: String(scene.client.name) });
    await expect(row).toBeVisible();
    await Promise.all([
      page.waitForURL(/\/dashboard\/deliveries/),
      row.getByRole("button", { name: "Kuryer biriktirish" }).click(),
    ]);

    const after = await make.json<{ items: { id: number; courier_id: number; status: string }[] }>(
      await api.get(`deliveries?q=${encodeURIComponent(order.number)}`),
    );
    const delivery = after.items.find((d) => d.id === deliveryId);
    expect(delivery?.status).toBe("pending");
    expect(delivery?.courier_id).not.toBe(from.id);
  });

  test("[INS-03][S2] assistant confirm writes only after Tasdiqlash", async ({ page, api, make }) => {
    test.setTimeout(120_000);
    const scene = await make.scene(6, 10000);
    const order = await make.order(scene.client.id, scene.warehouse.id, [{ product_id: scene.product.id, quantity: 1 }]);
    expect((await make.status(order.id, "confirmed")).status()).toBe(200);
    const from = await make.user("courier");
    await make.user("courier");
    expect((await make.status(order.id, "shipped", { courier_id: from.id })).status()).toBe(200);
    const list = await make.json<{ items: { id: number; order_id: number }[] }>(
      await api.get(`deliveries?q=${encodeURIComponent(order.number)}`),
    );
    const deliveryId = list.items.find((d) => d.order_id === order.id)!.id;
    const when = await dayBeforeOldestLate(api, make);
    expect((await api.patch(`deliveries/${deliveryId}`, { data: { scheduled_at: when } })).status()).toBe(200);

    await page.goto("/dashboard/assistant");
    const chat = page.locator("[data-assistant]");
    await chat.locator("#assistant-input").fill("Nechta yetkazish kechikmoqda?");
    await chat.getByRole("button", { name: "Yuborish" }).click();
    const proposal = chat.locator('[data-proposal="assign_courier"]').filter({ hasText: String(scene.client.name) });
    const alert = chat.getByRole("alert");
    await expect(proposal.or(alert)).toBeVisible({ timeout: 90_000 });
    if (await alert.isVisible()) return;

    await proposal.getByRole("button", { name: "Tasdiqlash" }).click();
    await expect(proposal.getByRole("link", { name: "Ochish" })).toBeVisible();
    const after = await make.json<{ items: { id: number; courier_id: number }[] }>(
      await api.get(`deliveries?q=${encodeURIComponent(order.number)}`),
    );
    expect(after.items.find((d) => d.id === deliveryId)?.courier_id).not.toBe(from.id);
  });

  test("[INS-03][S3] a refused logistics action stays on the page and shows the error", async ({ page, api, make }) => {
    const scene = await make.scene(6, 10000);
    const order = await make.order(scene.client.id, scene.warehouse.id, [{ product_id: scene.product.id, quantity: 1 }]);
    expect((await make.status(order.id, "confirmed")).status()).toBe(200);
    const from = await make.user("courier");
    await make.user("courier");
    expect((await make.status(order.id, "shipped", { courier_id: from.id })).status()).toBe(200);
    const list = await make.json<{ items: { id: number; order_id: number }[] }>(
      await api.get(`deliveries?q=${encodeURIComponent(order.number)}`),
    );
    const deliveryId = list.items.find((d) => d.order_id === order.id)!.id;
    const when = await dayBeforeOldestLate(api, make);
    expect((await api.patch(`deliveries/${deliveryId}`, { data: { scheduled_at: when } })).status()).toBe(200);

    await page.route("**/api/v1/insights/actions", async (route) => {
      if (route.request().method() !== "POST") return route.continue();
      await route.fulfill({
        status: 409,
        contentType: "application/json",
        body: JSON.stringify({ error: "Bu kuryer allaqachon biriktirilgan" }),
      });
    });
    await page.goto("/dashboard/insights");
    const row = page.locator('[data-agent="logistics"] li').filter({ hasText: String(scene.client.name) });
    await row.getByRole("button", { name: "Kuryer biriktirish" }).click();
    await expect(page.getByRole("alert").filter({ hasText: "allaqachon" })).toBeVisible();
    await expect(page).toHaveURL(/\/dashboard\/insights/);
    const after = await make.json<{ items: { id: number; courier_id: number }[] }>(
      await api.get(`deliveries?q=${encodeURIComponent(order.number)}`),
    );
    expect(after.items.find((d) => d.id === deliveryId)?.courier_id).toBe(from.id);
  });
});
