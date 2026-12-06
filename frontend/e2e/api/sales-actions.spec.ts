import { expect, test } from "../fixtures";

test.describe("API · sales insight writes", () => {
  test("[API-SLS][S1] planning a visit twice keeps one planned row", async ({ api, make }) => {
    const agent = await make.user("agent");
    const client = await make.client({ agent_id: agent.id });
    const body = { agent: "sales", type: "plan_visit", client_id: client.id, agent_id: agent.id };

    const first = await make.json<{ visit: { id: number; status: string }; href: string }>(
      await api.post("insights/actions", { data: body }),
    );
    expect(first.visit.status).toBe("planned");
    expect(first.href).toBe("/dashboard/visits");

    const second = await make.json<{ visit: { id: number; status: string } }>(await api.post("insights/actions", { data: body }));
    expect(second.visit.id).toBe(first.visit.id);

    const list = await make.json<{ total: number }>(await api.get(`visits?agent_id=${agent.id}&q=${encodeURIComponent(String(client.name))}`));
    expect(Number(list.total)).toBe(1);

    const chat = await api.post("agents/chat", { data: { agent: "sales", messages: [{ role: "user", content: "Faol emas mijozlar" }] } });
    expect(chat.status()).toBe(200);
    const reply = (await chat.json()) as { agent: string; actions?: { type: string }[] };
    expect(reply.agent).toBe("sales");
    for (const action of reply.actions ?? []) expect(action.type).toBe("plan_visit");
  });

  test("[API-SLS][S2] a mismatched agent is refused, and a finished visit is not replaced", async ({ api, make }) => {
    const agent = await make.user("agent");
    const other = await make.user("agent");
    const client = await make.client({ agent_id: agent.id });
    const mismatch = await api.post("insights/actions", {
      data: { agent: "sales", type: "plan_visit", client_id: client.id, agent_id: other.id },
    });
    expect(mismatch.status()).toBe(422);

    const planned = await make.json<{ visit: { id: number } }>(
      await api.post("insights/actions", { data: { agent: "sales", type: "plan_visit", client_id: client.id, agent_id: agent.id } }),
    );
    expect((await api.patch(`visits/${planned.visit.id}`, { data: { action: "complete", outcome: "E2E" } })).status()).toBe(200);
    const again = await api.post("insights/actions", {
      data: { agent: "sales", type: "plan_visit", client_id: client.id, agent_id: agent.id },
    });
    expect(again.status()).toBe(409);
    expect((await again.json()).error).toMatch(/tashrif allaqachon/);
  });

  test("[API-SLS][S3] the wrong role, a missing client and a bad body write nothing", async ({ api, apiAs, make }) => {
    const before = await make.json<{ total: number }>(await api.get("visits?limit=1"));
    const auditor = await apiAs("auditor1");
    const agent = await make.user("agent");
    const client = await make.client({ agent_id: agent.id });
    expect((await auditor.post("insights/actions", { data: { agent: "sales", type: "plan_visit", client_id: client.id, agent_id: agent.id } })).status()).toBe(403);
    expect((await api.post("insights/actions", { data: { agent: "sales", type: "plan_visit", client_id: 99999999, agent_id: agent.id } })).status()).toBe(404);
    expect((await api.post("insights/actions", { data: { agent: "sales", type: "plan_visit" } })).status()).toBe(422);
    const after = await make.json<{ total: number }>(await api.get("visits?limit=1"));
    expect(after.total).toBe(before.total);
  });
});
