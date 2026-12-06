import { expect, test } from "../fixtures";

function tin() {
  return `${Date.now()}`.slice(-8) + String(Math.floor(Math.random() * 10));
}

test.describe("API · partner settings", () => {
  test("[API-PRT][S1] a partner is stored and is not a supplier", async ({ api, make }) => {
    const name = `E2E hamkor ${make.tag()}`;
    const inn = tin();
    const created = await make.json<{ id: number; inn: string; legal_name: string }>(
      await api.post("partners", { data: { name, legal_name: `${name} MChJ`, inn, phone: "+998901112233", address: "Toshkent", active: true } }),
    );
    expect(created.inn).toBe(inn);
    const listed = await make.json<{ items: { id: number }[] }>(await api.get(`partners?q=${encodeURIComponent(inn)}&limit=20`));
    expect(listed.items.some((row) => row.id === created.id)).toBe(true);
    const renamed = await make.json<{ phone: string }>(
      await api.patch(`partners/${created.id}`, { data: { name, legal_name: `${name} MChJ`, inn, phone: "+998900000001", address: "Toshkent", active: true } }),
    );
    expect(renamed.phone).toBe("+998900000001");
    const suppliers = await make.json<{ items: { name: string }[] }>(await api.get(`suppliers?q=${encodeURIComponent(name)}&limit=20`));
    expect(suppliers.items.some((row) => row.name === name)).toBe(false);
    const blank = await make.json<{ inn: string | null }>(await api.post("partners", { data: { name: `E2E hamkor ${make.tag()}`, inn: "" } }));
    expect(blank.inn).toBeNull();
  });

  test("[API-PRT][S2] a repeated name, a repeated INN and a bad INN are refused", async ({ api, make }) => {
    const name = `E2E hamkor ${make.tag()}`;
    const inn = tin();
    const body = { name, inn, active: true };
    const created = await make.json<{ id: number }>(await api.post("partners", { data: body }));
    expect((await api.post("partners", { data: { name, inn: tin() } })).status()).toBe(409);
    expect((await api.post("partners", { data: { name: `E2E hamkor ${make.tag()}`, inn } })).status()).toBe(409);
    expect((await api.post("partners", { data: { name: `E2E hamkor ${make.tag()}`, inn: "12345" } })).status()).toBe(422);
    await make.json(await api.patch(`partners/${created.id}`, { data: { ...body, active: false } }));
    const active = await make.json<{ items: { id: number }[] }>(await api.get(`partners?active=true&q=${encodeURIComponent(name)}&limit=20`));
    expect(active.items.some((row) => row.id === created.id)).toBe(false);
  });

  test("[API-PRT][S3] a role without access, a guest and a short name do not write", async ({ api, apiAs, make }) => {
    const before = await make.json<{ total: number }>(await api.get("partners?limit=1"));
    const auditor = await apiAs("auditor1");
    expect((await auditor.post("partners", { data: { name: `E2E hamkor ${make.tag()}` } })).status()).toBe(403);
    const guest = await apiAs(null);
    expect((await guest.get("partners")).status()).toBe(401);
    expect((await guest.post("partners", { data: { name: "E2E mehmon" } })).status()).toBe(401);
    expect((await api.post("partners", { data: { name: "A" } })).status()).toBe(422);
    expect((await api.get("partners/99999999")).status()).toBe(404);
    const after = await make.json<{ total: number }>(await api.get("partners?limit=1"));
    expect(after.total).toBe(before.total);
  });
});
