import { expect, test } from "../fixtures";

interface Kpi {
  id: number;
  metric: string;
  plan_source: "manual" | "monthly_plan";
  plan: number;
  active: boolean;
}

test.describe("API · team KPI", () => {
  test("[API-KPI][S1] a manager sees only linked agents; couriers stay company-wide", async ({ api, apiAs, make }) => {
    const [first, second, courier] = await Promise.all([make.user("agent"), make.user("agent"), make.user("courier")]);
    const manager = await apiAs("manager");
    const me = await make.json<{ user: { id: number } }>(await manager.get("auth/me"));

    expect((await api.put(`team/${me.user.id}`, { data: { agent_ids: [first.id] } })).status()).toBe(204);

    const own = await make.json<{ agents: { id: number }[]; couriers: { id: number }[] }>(await manager.get("agents"));
    expect(own.agents.map((row) => row.id)).toContain(first.id);
    expect(own.agents.map((row) => row.id)).not.toContain(second.id);
    expect(own.couriers.map((row) => row.id)).toContain(courier.id);

    const all = await make.json<{ agents: { id: number }[] }>(await api.get("agents"));
    const ids = all.agents.map((row) => row.id);
    expect(ids).toContain(first.id);
    expect(ids).toContain(second.id);
  });

  test("[API-KPI][S2] the agent revenue card follows the revenue KPI, then returns to the user plan", async ({ api, make }) => {
    const agent = await make.user("agent", "Sinov-Parol-2026!", { monthly_plan: 50000 });
    const defs = await make.json<{ items: Kpi[] }>(await api.get("team/kpis?role=agent"));
    const revenue = defs.items.find((row) => row.metric === "revenue");
    expect(revenue).toBeTruthy();
    const previous = { plan_source: revenue!.plan_source, plan: revenue!.plan, active: revenue!.active };

    try {
      expect((await api.patch(`team/kpis/${revenue!.id}`, { data: { plan_source: "manual", plan: 123456, active: true } })).status()).toBe(200);
      const shown = await make.json<{ agents: { id: number; monthly_plan: number }[] }>(await api.get("agents"));
      expect(shown.agents.find((row) => row.id === agent.id)?.monthly_plan).toBe(123456);
    } finally {
      expect((await api.patch(`team/kpis/${revenue!.id}`, { data: previous })).status()).toBe(200);
    }

    const restored = await make.json<{ agents: { id: number; monthly_plan: number }[] }>(await api.get("agents"));
    expect(restored.agents.find((row) => row.id === agent.id)?.monthly_plan).toBe(50000);
  });

  test("[API-KPI][S3] bad team writes and the wrong role do not change the hierarchy", async ({ api, apiAs, make }) => {
    const [boss, agent, courier] = await Promise.all([make.user("manager"), make.user("agent"), make.user("courier")]);
    const defs = await make.json<{ items: Kpi[] }>(await api.get("team/kpis?role=agent"));
    const revenue = defs.items.find((row) => row.metric === "revenue");
    expect(revenue).toBeTruthy();

    const manager = await apiAs("manager");
    expect((await manager.patch(`team/kpis/${revenue!.id}`, { data: { plan_source: "manual", plan: 1, active: true } })).status()).toBe(403);
    expect((await manager.put(`team/${boss.id}`, { data: { agent_ids: [agent.id] } })).status()).toBe(403);
    expect((await api.patch(`team/kpis/${revenue!.id}`, { data: { plan_source: "manual", plan: -1, active: true } })).status()).toBe(422);
    expect((await api.patch(`team/kpis/${revenue!.id}`, { data: { plan_source: "sql", plan: 1, active: true } })).status()).toBe(422);
    expect((await api.get("team/kpis?role=boss")).status()).toBe(422);
    expect((await api.patch("team/kpis/999999999", { data: { plan_source: "manual", plan: 1, active: true } })).status()).toBe(404);

    expect((await api.put(`team/${boss.id}`, { data: { agent_ids: [courier.id] } })).status()).toBe(422);
    expect((await api.put(`team/${agent.id}`, { data: { agent_ids: [] } })).status()).toBe(422);
    expect((await api.put("team/999999999", { data: { agent_ids: [] } })).status()).toBe(422);
    expect((await api.put(`team/${boss.id}`, { data: { agent_ids: [agent.id, agent.id] } })).status()).toBe(204);

    const team = await make.json<{ items: { id: number; agents: { id: number }[] }[] }>(await api.get("team"));
    expect(team.items.find((row) => row.id === boss.id)?.agents.map((row) => row.id)).toEqual([agent.id]);

    const guest = await apiAs(null);
    expect((await guest.get("team")).status()).toBe(401);
  });
});
