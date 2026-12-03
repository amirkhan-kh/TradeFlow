import { expect, type APIRequestContext } from "@playwright/test";
import type { Factory } from "../factories";
import { test } from "../fixtures";

interface Reply {
  ok: true;
  reply: string;
}

interface LinkRow {
  code: string;
  chat_id: string | null;
  client_name: string;
}

function chatOf(tag: string) {
  let n = 0;
  for (const ch of tag) n = (n * 33 + ch.charCodeAt(0)) >>> 0;
  return 700_000_000 + (n % 200_000_000);
}

async function telegramBot(api: APIRequestContext, token: string, updateId: number, chat: number, text: string) {
  const res = await api.post(`public/integrations/${token}/telegram`, {
    data: { update_id: updateId, message: { text, chat: { id: chat } } },
  });
  expect(res.status(), await res.text()).toBe(200);
  return res.json() as Promise<Reply>;
}

async function connect(api: APIRequestContext, make: Factory) {
  const integration = await make.json<{ id: number; token: string }>(
    await api.post("integrations", {
      data: {
        provider: "telegram",
        name: `E2E telegram ${make.tag()}`.slice(0, 80),
        config: { bot_token: "123456:TEST", chat_id: "1" },
        events: [],
        active: true,
      },
    }),
  );
  return integration;
}

test.describe("API · telegram outlet bot", () => {
  test("[API-TG][S1] a linked outlet creates one sale, and the same update does not create another", async ({ api, make }) => {
    const { warehouse, product, client } = await make.scene(4, 10000);
    const bot = await connect(api, make);
    const code = await make.json<LinkRow>(await api.post(`integrations/${bot.id}/telegram/codes`, { data: { client_id: client.id } }));
    expect(code.code).toMatch(/^[A-Z2-9]{8}$/);
    expect(code.chat_id).toBeNull();

    const chat = chatOf(make.tag());
    let update = chat;
    const hello = await telegramBot(api, bot.token, update++, chat, `/start ${code.code.toLowerCase()}`);
    expect(hello.reply).toContain(`Ulandi: ${client.name}`);

    const links = await make.json<{ items: LinkRow[] }>(await api.get(`integrations/${bot.id}/telegram`));
    expect(links.items.find((row) => row.client_name === client.name)?.chat_id).toBe(String(chat));

    const asked = await telegramBot(api, bot.token, update++, chat, "/buyurtma");
    if (!asked.reply.includes("Qator:")) {
      const picked = await telegramBot(api, bot.token, update++, chat, String(warehouse.code));
      expect(picked.reply).toContain(`Ombor: ${warehouse.name}`);
    }

    const added = await telegramBot(api, bot.token, update++, chat, `${product.sku} 2`);
    expect(added.reply).toContain("Qo'shildi");
    const doneId = update++;
    const done = await telegramBot(api, bot.token, doneId, chat, "/tayyor");
    expect(done.reply).toContain("qabul qilindi");
    expect(done.reply).toContain("20 000 so'm");
    const again = await telegramBot(api, bot.token, doneId, chat, "/tayyor");
    expect(again.reply).toBe(done.reply);

    const page = await make.json<{ items: { note: string | null; total: number; status: string; warehouse_id: number }[]; total: number }>(
      await api.get(`orders?q=${encodeURIComponent(String(client.name))}&status=new&limit=20`),
    );
    const orders = page.items.filter((row) => row.note === "Telegram");
    expect(orders).toHaveLength(1);
    expect(orders[0].total).toBe(20000);
    expect(orders[0].status).toBe("new");
    expect(orders[0].warehouse_id).toBe(warehouse.id);
  });

  test("[API-TG][S2] akt sverki reuses the client ledger", async ({ api, make }) => {
    const { warehouse, product, client } = await make.scene(4, 10000);
    const order = await make.order(client.id, warehouse.id, [{ product_id: product.id, quantity: 1 }]);
    expect((await make.status(order.id, "confirmed")).status()).toBe(200);
    expect((await make.status(order.id, "shipped")).status()).toBe(200);
    expect((await api.post("payments", { data: { client_id: client.id, amount: 4000, method: "cash" } })).status()).toBe(201);

    const bot = await connect(api, make);
    const code = await make.json<LinkRow>(await api.post(`integrations/${bot.id}/telegram/codes`, { data: { client_id: client.id } }));
    const chat = chatOf(make.tag());
    let update = chat + 1;
    await telegramBot(api, bot.token, update++, chat, `/start ${code.code}`);
    const akt = await telegramBot(api, bot.token, update++, chat, "akt sverki");
    expect(akt.reply).toContain(`Akt sverki — ${client.name}`);
    expect(akt.reply).toContain(order.number);
    expect(akt.reply).toContain("debet");
    expect(akt.reply).toContain("kredit");
    expect(akt.reply).toContain("6 000 so'm");

    const stranger = await telegramBot(api, bot.token, update++, chat + 1, "/akt");
    expect(stranger.reply).toContain("/start");
  });

  test("[API-TG][S3] a bad code, an unknown sku, the credit limit and the wrong role do not write an order", async ({ api, apiAs, make }) => {
    const { warehouse, product } = await make.scene(2, 10000);
    const client = await make.json<{ id: number; name: string }>(
      await api.post("clients", { data: { name: `E2E tg limit ${make.tag()}`, region: "Toshkent", segment: "B", credit_limit: 1000 } }),
    );
    const bot = await connect(api, make);
    const code = await make.json<LinkRow>(await api.post(`integrations/${bot.id}/telegram/codes`, { data: { client_id: client.id } }));
    const chat = chatOf(make.tag());
    let update = chat + 50;

    const badCode = await telegramBot(api, bot.token, update++, chat, "/start NOPE");
    expect(badCode.reply).toContain("Kod topilmadi");
    await telegramBot(api, bot.token, update++, chat, `/start ${code.code}`);

    const asked = await telegramBot(api, bot.token, update++, chat, "/buyurtma");
    if (!asked.reply.includes("Qator:")) {
      const missed = await telegramBot(api, bot.token, update++, chat, "NO-SUCH-WH");
      expect(missed.reply).toContain("Ombor topilmadi");
      const picked = await telegramBot(api, bot.token, update++, chat, String(warehouse.code));
      expect(picked.reply).toContain("Qator:");
    }
    const missing = await telegramBot(api, bot.token, update++, chat, "NO-SKU 1");
    expect(missing.reply).toContain("Tovar topilmadi");
    await telegramBot(api, bot.token, update++, chat, `${product.sku} 1`);
    const blocked = await telegramBot(api, bot.token, update++, chat, "/tayyor");
    expect(blocked.reply).toContain("kredit limiti");

    const page = await make.json<{ items: { note: string | null }[] }>(
      await api.get(`orders?q=${encodeURIComponent(client.name)}&limit=20`),
    );
    expect(page.items.filter((row) => row.note === "Telegram")).toHaveLength(0);

    const manager = await apiAs("manager");
    expect((await manager.post(`integrations/${bot.id}/telegram/codes`, { data: { client_id: client.id } })).status()).toBe(403);
    expect((await api.post(`public/integrations/${"ab".repeat(24)}/telegram`, { data: { update_id: 1 } })).status()).toBe(404);
    expect((await api.post(`public/integrations/${bot.token}/telegram`, { data: {} })).status()).toBe(422);
    expect((await api.post(`integrations/${bot.id}/telegram/codes`, { data: { client_id: 9_999_999 } })).status()).toBe(404);

    const hook = await make.json<{ id: number; token: string }>(
      await api.post("integrations", {
        data: { provider: "webhook", name: `E2E hook ${make.tag()}`.slice(0, 80), config: { url: "https://example.com/hook" }, events: [], active: true },
      }),
    );
    expect((await api.post(`integrations/${hook.id}/telegram/codes`, { data: { client_id: client.id } })).status()).toBe(404);
    expect((await api.post(`public/integrations/${hook.token}/telegram`, { data: { update_id: 1, message: { text: "/akt", chat: { id: chat } } } })).status()).toBe(404);
  });
});
