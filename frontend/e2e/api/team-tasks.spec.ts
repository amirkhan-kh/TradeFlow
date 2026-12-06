import { expect, type APIRequestContext } from "@playwright/test";
import { test as apiTest } from "../fixtures";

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

apiTest.describe("API · team tasks", () => {
  apiTest("[API-TSK][S1] a task is assigned and the assignee marks it done", async ({ api, make, playwright, baseURL }) => {
    const agent = await make.user("agent");
    const client = await make.client();
    const stock = await make.json<{ total: number | string }>(await api.get("stock/movements?limit=1"));
    const payments = await make.json<{ total: number | string }>(await api.get("payments?limit=1"));
    const before = await make.json<{ balance: string }>(await api.get(`clients/${client.id}`));
    const title = `E2E vazifa ${make.tag()}`;
    const createdRes = await api.post("team-tasks", {
      data: { title, body: "Eshikka qoldiring", assignee_id: agent.id, client_id: client.id, due_on: "2026-12-20" },
    });
    expect(createdRes.status()).toBe(201);
    const created = await make.json<{ id: number; status: string; client_name: string; due_on: string; created_by: number }>(createdRes);
    expect(created.status).toBe("open");
    expect(created.due_on).toBe("2026-12-20");
    expect(created.client_name).toContain("E2E mijoz");
    const me = await make.json<{ user: { id: number } }>(await api.get("auth/me"));
    expect(created.created_by).toBe(me.user.id);
    const listed = await make.json<{ items: { id: number }[] }>(await api.get(`team-tasks?q=${encodeURIComponent(title)}&limit=20`));
    expect(listed.items.some((row) => row.id === created.id)).toBe(true);
    const patched = await make.json<{ status: string; due_on: string; body: string | null }>(
      await api.patch(`team-tasks/${created.id}`, {
        data: { title, body: "", assignee_id: agent.id, client_id: client.id, due_on: "2026-12-21" },
      }),
    );
    expect(patched.status).toBe("open");
    expect(patched.due_on).toBe("2026-12-21");
    expect(patched.body).toBeNull();
    const actor = await session(playwright, baseURL!, agent);
    try {
      const doneRes = await actor.patch(`team-tasks/${created.id}/status`, { data: { status: "done" } });
      expect(doneRes.status()).toBe(200);
      expect((await doneRes.json()).status).toBe("done");
      const again = await actor.patch(`team-tasks/${created.id}/status`, { data: { status: "done" } });
      expect(again.status()).toBe(409);
      expect((await again.json()).error).toBe("Holat allaqachon shunday");
      expect((await actor.patch(`team-tasks/${created.id}/status`, { data: { status: "cancelled" } })).status()).toBe(403);
    } finally {
      await actor.dispose();
    }
    const still = await make.json<{ status: string }>(await api.get(`team-tasks/${created.id}`));
    expect(still.status).toBe("done");
    const afterClient = await make.json<{ balance: string }>(await api.get(`clients/${client.id}`));
    expect(afterClient.balance).toBe(before.balance);
    const stockAfter = await make.json<{ total: number | string }>(await api.get("stock/movements?limit=1"));
    const payAfter = await make.json<{ total: number | string }>(await api.get("payments?limit=1"));
    expect(String(stockAfter.total)).toBe(String(stock.total));
    expect(String(payAfter.total)).toBe(String(payments.total));
  });

  apiTest("[API-TSK][S2] a bad assignee, a missing client and a repeated status are refused", async ({ api, make, playwright, baseURL }) => {
    const agent = await make.user("agent");
    const courier = await make.user("courier");
    const auditor = await make.user("auditor");
    const me = await make.json<{ user: { id: number } }>(await api.get("auth/me"));
    const before = await make.json<{ total: number }>(await api.get("team-tasks?limit=1"));
    const badRole = await api.post("team-tasks", { data: { title: "E2E yomon rol", assignee_id: auditor.id } });
    expect(badRole.status()).toBe(422);
    expect((await badRole.json()).error).toBe("Xodim topilmadi yoki bu vazifaga mos emas");
    expect((await api.post("team-tasks", { data: { title: "E2E admin", assignee_id: me.user.id } })).status()).toBe(422);
    expect((await api.post("team-tasks", { data: { title: "E2E yo'q", assignee_id: 99999999 } })).status()).toBe(422);
    const missingClient = await api.post("team-tasks", { data: { title: "E2E mijozsiz", assignee_id: agent.id, client_id: 99999999 } });
    expect(missingClient.status()).toBe(404);
    expect((await missingClient.json()).error).toBe("Mijoz topilmadi");
    const badDate = await api.post("team-tasks", { data: { title: "E2E sana", assignee_id: agent.id, due_on: "2026-02-31" } });
    expect(badDate.status()).toBe(422);
    expect((await badDate.json()).error).toBe("Sana noto'g'ri");
    const afterFail = await make.json<{ total: number }>(await api.get("team-tasks?limit=1"));
    expect(afterFail.total).toBe(before.total);

    const title = `E2E kuryer ${make.tag()}`;
    const createdRes = await api.post("team-tasks", { data: { title, assignee_id: courier.id } });
    expect(createdRes.status()).toBe(201);
    const created = await make.json<{ id: number; client_id: number | null; due_on: string | null }>(createdRes);
    expect(created.client_id).toBeNull();
    expect(created.due_on).toBeNull();
    const actor = await session(playwright, baseURL!, agent);
    try {
      expect((await actor.patch(`team-tasks/${created.id}/status`, { data: { status: "cancelled" } })).status()).toBe(403);
    } finally {
      await actor.dispose();
    }
    const cancelled = await make.json<{ status: string }>(await api.patch(`team-tasks/${created.id}/status`, { data: { status: "cancelled" } }));
    expect(cancelled.status).toBe("cancelled");
    const repeat = await api.patch(`team-tasks/${created.id}/status`, { data: { status: "cancelled" } });
    expect(repeat.status()).toBe(409);
    expect((await repeat.json()).error).toBe("Holat allaqachon shunday");
    const forward = await api.patch(`team-tasks/${created.id}/status`, { data: { status: "done" } });
    expect(forward.status()).toBe(422);
    expect((await forward.json()).error).toBe("Holat noto'g'ri");
    const moved = await api.patch(`team-tasks/${created.id}`, { data: { title, assignee_id: auditor.id } });
    expect(moved.status()).toBe(422);
    const row = await make.json<{ assignee_id: number; status: string }>(await api.get(`team-tasks/${created.id}`));
    expect(row.assignee_id).toBe(courier.id);
    expect(row.status).toBe("cancelled");
  });

  apiTest("[API-TSK][S3] another person cannot write or see the task", async ({ api, apiAs, make, playwright, baseURL }) => {
    const owner = await make.user("agent");
    const other = await make.user("agent");
    const title = `E2E yopiq ${make.tag()}`;
    const createdRes = await api.post("team-tasks", { data: { title, assignee_id: owner.id } });
    expect(createdRes.status()).toBe(201);
    const created = await make.json<{ id: number }>(createdRes);
    const total = await make.json<{ total: number }>(await api.get("team-tasks?limit=1"));
    const auditor = await apiAs("auditor1");
    expect((await auditor.post("team-tasks", { data: { title: `E2E auditor ${make.tag()}`, assignee_id: owner.id } })).status()).toBe(403);
    expect((await auditor.patch(`team-tasks/${created.id}/status`, { data: { status: "done" } })).status()).toBe(403);
    const guest = await apiAs(null);
    expect((await guest.get("team-tasks")).status()).toBe(401);
    expect((await guest.post("team-tasks", { data: { title: "E2E mehmon", assignee_id: owner.id } })).status()).toBe(401);
    expect((await api.post("team-tasks", { data: { title: "A", assignee_id: owner.id } })).status()).toBe(422);
    expect((await api.get("team-tasks/99999999")).status()).toBe(404);
    const ownerCtx = await session(playwright, baseURL!, owner);
    try {
      const otherCtx = await session(playwright, baseURL!, other);
      try {
        const ownList = await make.json<{ items: { id: number }[] }>(await ownerCtx.get("team-tasks?limit=50"));
        expect(ownList.items.some((row) => row.id === created.id)).toBe(true);
        const otherList = await make.json<{ items: { id: number }[] }>(await otherCtx.get("team-tasks?limit=50"));
        expect(otherList.items.some((row) => row.id === created.id)).toBe(false);
        expect((await otherCtx.get(`team-tasks/${created.id}`)).status()).toBe(404);
        expect((await otherCtx.patch(`team-tasks/${created.id}/status`, { data: { status: "done" } })).status()).toBe(403);
        expect((await otherCtx.post("team-tasks", { data: { title: "E2E begona", assignee_id: other.id } })).status()).toBe(403);
        const seen = await make.json<{ id: number }>(await auditor.get(`team-tasks/${created.id}`));
        expect(seen.id).toBe(created.id);
      } finally {
        await otherCtx.dispose();
      }
    } finally {
      await ownerCtx.dispose();
    }
    const after = await make.json<{ total: number }>(await api.get("team-tasks?limit=1"));
    expect(after.total).toBe(total.total);
    const row = await make.json<{ status: string }>(await api.get(`team-tasks/${created.id}`));
    expect(row.status).toBe("open");
  });
});
