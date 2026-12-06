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

test.describe("API · employee balance", () => {
  test("[API-EMB][S1] cash given and taken back changes only the employee balance", async ({ api, make }) => {
    const courier = await make.user("courier");
    const client = await make.client();
    const stock = await make.json<{ total: number | string }>(await api.get("stock/movements?limit=1"));
    const payments = await make.json<{ total: number | string }>(await api.get("payments?limit=1"));
    const expenses = await make.json<{ total: number | string }>(await api.get("expenses?limit=1"));
    const before = await make.json<{ balance: string | number }>(await api.get(`clients/${client.id}`));
    const first = await api.post("employee-balances", { data: { user_id: courier.id, kind: "in", amount: 10000, occurred_on: "2026-12-05", note: "kassa" } });
    expect(first.status()).toBe(201);
    expect((await first.json()).balance).toBe(10000);
    expect((await api.post("employee-balances", { data: { user_id: courier.id, kind: "in", amount: 0.1, occurred_on: "2026-12-05" } })).status()).toBe(201);
    const coins = await make.json<{ balance: number; note: string | null }>(
      await api.post("employee-balances", { data: { user_id: courier.id, kind: "in", amount: 0.2, occurred_on: "2026-12-05", note: "" } }),
    );
    expect(coins.balance).toBe(10000.3);
    expect(coins.note).toBeNull();
    const back = await make.json<{ balance: number }>(
      await api.post("employee-balances", { data: { user_id: courier.id, kind: "out", amount: 2000, occurred_on: "2026-12-06" } }),
    );
    expect(back.balance).toBe(8000.3);
    const summary = await make.json<{ items: { user_id: number; balance: number }[] }>(
      await api.get(`employee-balances?q=${encodeURIComponent(courier.full_name)}&limit=20`),
    );
    expect(summary.items.some((row) => row.user_id === courier.id && row.balance === 8000.3)).toBe(true);
    const ledger = await make.json<{ balance: number; items: { kind: string }[] }>(await api.get(`employee-balances/ledger?user_id=${courier.id}&limit=20`));
    expect(ledger.balance).toBe(8000.3);
    expect(ledger.items.some((row) => row.kind === "out")).toBe(true);
    const after = await make.json<{ balance: string | number }>(await api.get(`clients/${client.id}`));
    expect(after.balance).toBe(before.balance);
    expect(String((await make.json<{ total: number | string }>(await api.get("stock/movements?limit=1"))).total)).toBe(String(stock.total));
    expect(String((await make.json<{ total: number | string }>(await api.get("payments?limit=1"))).total)).toBe(String(payments.total));
    expect(String((await make.json<{ total: number | string }>(await api.get("expenses?limit=1"))).total)).toBe(String(expenses.total));
  });

  test("[API-EMB][S2] an overdraft, a bad holder and a bad amount are refused", async ({ api, make }) => {
    const agent = await make.user("agent");
    const auditor = await make.user("auditor");
    const manager = await make.user("manager");
    const me = await make.json<{ user: { id: number } }>(await api.get("auth/me"));
    const before = await make.json<{ total: number }>(await api.get("employee-balances?limit=1"));
    const overdraft = await api.post("employee-balances", { data: { user_id: agent.id, kind: "out", amount: 1, occurred_on: "2026-12-05" } });
    expect(overdraft.status()).toBe(422);
    expect((await overdraft.json()).error).toBe("Xodim balansida yetarli pul yo'q");
    expect((await api.post("employee-balances", { data: { user_id: auditor.id, kind: "in", amount: 10, occurred_on: "2026-12-05" } })).status()).toBe(422);
    expect((await api.post("employee-balances", { data: { user_id: me.user.id, kind: "in", amount: 10, occurred_on: "2026-12-05" } })).status()).toBe(422);
    expect((await api.post("employee-balances", { data: { user_id: 99999999, kind: "in", amount: 10, occurred_on: "2026-12-05" } })).status()).toBe(422);
    expect((await api.post("employee-balances", { data: { user_id: agent.id, kind: "in", amount: 0, occurred_on: "2026-12-05" } })).status()).toBe(422);
    const tiny = await api.post("employee-balances", { data: { user_id: agent.id, kind: "in", amount: 0.001, occurred_on: "2026-12-05" } });
    expect(tiny.status()).toBe(422);
    expect((await tiny.json()).error).toBe("Summa musbat bo'lishi kerak");
    const badDate = await api.post("employee-balances", { data: { user_id: agent.id, kind: "in", amount: 10, occurred_on: "2026-02-31" } });
    expect(badDate.status()).toBe(422);
    expect((await badDate.json()).error).toBe("Sana noto'g'ri");
    expect((await api.post("employee-balances", { data: { user_id: agent.id, kind: "salary", amount: 10, occurred_on: "2026-12-05" } })).status()).toBe(422);
    const untouched = await make.json<{ total: number }>(await api.get("employee-balances?limit=1"));
    expect(untouched.total).toBe(before.total);

    const given = await make.json<{ balance: number }>(await api.post("employee-balances", { data: { user_id: agent.id, kind: "in", amount: 100, occurred_on: "2026-12-05" } }));
    expect(given.balance).toBe(100);
    const tooMuch = await api.post("employee-balances", { data: { user_id: agent.id, kind: "out", amount: 100.01, occurred_on: "2026-12-05" } });
    expect(tooMuch.status()).toBe(422);
    expect((await tooMuch.json()).error).toBe("Xodim balansida yetarli pul yo'q");
    const drained = await make.json<{ balance: number }>(await api.post("employee-balances", { data: { user_id: agent.id, kind: "out", amount: 100, occurred_on: "2026-12-05" } }));
    expect(drained.balance).toBe(0);
    expect((await api.post("employee-balances", { data: { user_id: agent.id, kind: "out", amount: 0.01, occurred_on: "2026-12-05" } })).status()).toBe(422);
    const kept = await make.json<{ balance: number }>(await api.get(`employee-balances/ledger?user_id=${agent.id}&limit=20`));
    expect(kept.balance).toBe(0);
    const boss = await make.json<{ balance: number }>(await api.post("employee-balances", { data: { user_id: manager.id, kind: "in", amount: 50, occurred_on: "2026-12-05" } }));
    expect(boss.balance).toBe(50);
  });

  test("[API-EMB][S3] another person cannot post or read the balance", async ({ api, apiAs, make, playwright, baseURL }) => {
    const owner = await make.user("agent");
    const other = await make.user("agent");
    const created = await api.post("employee-balances", { data: { user_id: owner.id, kind: "in", amount: 500, occurred_on: "2026-12-05" } });
    expect(created.status()).toBe(201);
    const total = await make.json<{ total: number }>(await api.get("employee-balances?limit=1"));
    const auditor = await apiAs("auditor1");
    expect((await auditor.post("employee-balances", { data: { user_id: owner.id, kind: "in", amount: 1, occurred_on: "2026-12-05" } })).status()).toBe(403);
    const guest = await apiAs(null);
    expect((await guest.get("employee-balances")).status()).toBe(401);
    expect((await guest.post("employee-balances", { data: { user_id: owner.id, kind: "out", amount: 1, occurred_on: "2026-12-05" } })).status()).toBe(401);
    const ownerCtx = await session(playwright, baseURL!, owner);
    try {
      const otherCtx = await session(playwright, baseURL!, other);
      try {
        expect((await ownerCtx.post("employee-balances", { data: { user_id: owner.id, kind: "out", amount: 1, occurred_on: "2026-12-05" } })).status()).toBe(403);
        expect((await otherCtx.get(`employee-balances/ledger?user_id=${owner.id}`)).status()).toBe(404);
        const hidden = await make.json<{ items: { user_id: number }[] }>(await otherCtx.get("employee-balances?limit=50"));
        expect(hidden.items.some((row) => row.user_id === owner.id)).toBe(false);
        const own = await make.json<{ balance: number }>(await ownerCtx.get(`employee-balances/ledger?user_id=${owner.id}`));
        expect(own.balance).toBe(500);
        const seen = await make.json<{ balance: number }>(await auditor.get(`employee-balances/ledger?user_id=${owner.id}`));
        expect(seen.balance).toBe(500);
      } finally {
        await otherCtx.dispose();
      }
    } finally {
      await ownerCtx.dispose();
    }
    const after = await make.json<{ total: number }>(await api.get("employee-balances?limit=1"));
    expect(after.total).toBe(total.total);
    const row = await make.json<{ balance: number }>(await api.get(`employee-balances/ledger?user_id=${owner.id}`));
    expect(row.balance).toBe(500);
  });
});
