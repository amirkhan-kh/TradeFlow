import { expect, test } from "../fixtures";

test.describe("API · order status CSV import", () => {
  test("[API-IMP][S1] preview does not write; commit confirms and reserves", async ({ api, make }) => {
    const { warehouse, product, client } = await make.scene(10, 10000);
    const order = await make.json<{ id: number; number: string }>(
      await api.post("orders", {
        data: { client_id: client.id, warehouse_id: warehouse.id, items: [{ product_id: product.id, quantity: 2 }] },
      }),
    );
    const csv = `\uFEFF"raqam","holat"\n"${order.number}","confirmed"`;

    const preview = await make.json<{
      committed: boolean;
      ready: number;
      failed: number;
      rows: { ok: boolean; current: string; status: string; error: string | null }[];
    }>(await api.post("orders/import", { data: { csv, commit: false } }));
    expect(preview).toMatchObject({ committed: false, ready: 1, failed: 0 });
    expect(preview.rows[0]).toMatchObject({ ok: true, current: "new", status: "confirmed", error: null });
    expect((await make.json<{ status: string }>(await api.get(`orders/${order.id}`))).status).toBe("new");
    expect(await make.stock(warehouse.id, product)).toMatchObject({ quantity: 10, reserved: 0 });

    const committed = await make.json<{ committed: boolean }>(await api.post("orders/import", { data: { csv, commit: true } }));
    expect(committed.committed).toBe(true);
    expect((await make.json<{ status: string }>(await api.get(`orders/${order.id}`))).status).toBe("confirmed");
    expect(await make.stock(warehouse.id, product)).toMatchObject({ quantity: 10, reserved: 2 });

    const again = await make.json<{ failed: number; rows: { ok: boolean; error: string | null }[] }>(
      await api.post("orders/import", { data: { csv, commit: false } }),
    );
    expect(again.failed).toBe(1);
    expect(again.rows[0].ok).toBe(false);
    expect(again.rows[0].error).toBe("Holat allaqachon shunday");
    expect(await make.stock(warehouse.id, product)).toMatchObject({ quantity: 10, reserved: 2 });
  });

  test("[API-IMP][S2] two steps ship and post the balance; a bad row writes nothing", async ({ api, make }) => {
    const { warehouse, product, client } = await make.scene(10, 10000);
    const order = await make.json<{ id: number; number: string }>(
      await api.post("orders", {
        data: { client_id: client.id, warehouse_id: warehouse.id, items: [{ product_id: product.id, quantity: 2 }] },
      }),
    );
    const csv = `number,status\n${order.number},confirmed\n${order.number},shipped`;
    const committed = await make.json<{ committed: boolean; ready: number }>(
      await api.post("orders/import", { data: { csv, commit: true } }),
    );
    expect(committed).toMatchObject({ committed: true, ready: 2 });
    expect((await make.json<{ status: string; delivery_status: string }>(await api.get(`orders/${order.id}`)))).toMatchObject({
      status: "shipped",
      delivery_status: "pending",
    });
    expect(await make.stock(warehouse.id, product)).toMatchObject({ quantity: 8, reserved: 0 });
    expect((await make.clientRow(client.id)).balance).toBe(20000);

    const fresh = await make.json<{ id: number; number: string }>(
      await api.post("orders", {
        data: { client_id: client.id, warehouse_id: warehouse.id, items: [{ product_id: product.id, quantity: 1 }] },
      }),
    );
    const mixed = `raqam;holat\n${fresh.number};confirmed\nNO-SUCH-${make.uid};confirmed`;
    const looked = await make.json<{ ready: number; failed: number }>(
      await api.post("orders/import", { data: { csv: mixed, commit: false } }),
    );
    expect(looked).toMatchObject({ ready: 1, failed: 1 });
    const refused = await api.post("orders/import", { data: { csv: mixed, commit: true } });
    expect(refused.status()).toBe(422);
    expect((await refused.json()).error).toBe("Importda xato qator bor");
    expect((await make.json<{ status: string }>(await api.get(`orders/${fresh.id}`))).status).toBe("new");
    expect(await make.stock(warehouse.id, product)).toMatchObject({ quantity: 8, reserved: 0 });
  });

  test("[API-IMP][S3] role, shape, illegal jump and stock conflict write nothing", async ({ api, apiAs, make }) => {
    const manager = await apiAs("manager");
    expect((await manager.post("orders/import", { data: { csv: "TF-000001,confirmed" } })).status()).toBe(403);

    expect((await api.post("orders/import", { data: { csv: "   " } })).status()).toBe(422);
    expect((await api.post("orders/import", { data: { csv: "raqam,holat\n" } })).status()).toBe(422);
    const big = Array.from({ length: 201 }, (_, i) => `TF-${i},confirmed`).join("\n");
    expect((await (await api.post("orders/import", { data: { csv: big } })).json()).error).toBe("Importda ko'pi bilan 200 qator");

    const { warehouse, product, client } = await make.scene(8, 10000);
    const order = await make.json<{ id: number; number: string }>(
      await api.post("orders", {
        data: { client_id: client.id, warehouse_id: warehouse.id, items: [{ product_id: product.id, quantity: 2 }] },
      }),
    );
    const jump = `${order.number},delivered`;
    const jumped = await make.json<{ rows: { ok: boolean; error: string | null }[] }>(
      await api.post("orders/import", { data: { csv: jump, commit: false } }),
    );
    expect(jumped.rows[0].ok).toBe(false);
    expect(jumped.rows[0].error).toContain("holatidan");
    expect((await api.post("orders/import", { data: { csv: jump, commit: true } })).status()).toBe(422);
    expect((await make.json<{ status: string }>(await api.get(`orders/${order.id}`))).status).toBe("new");

    const reason = await make.json<{ id: number }>(
      await api.post("catalogs/return-reasons", { data: { name: `E2E imp ${make.uid}` } }),
    );
    const back = await make.json<{ id: number; number: string }>(
      await api.post("orders", {
        data: {
          type: "shelf_return",
          client_id: client.id,
          warehouse_id: warehouse.id,
          return_reason_id: reason.id,
          items: [{ product_id: product.id, quantity: 2 }],
        },
      }),
    );
    expect((await api.post(`orders/${back.id}/status`, { data: { status: "confirmed" } })).status()).toBe(200);
    expect((await api.post(`orders/${back.id}/status`, { data: { status: "shipped" } })).status()).toBe(200);
    const restock = `${back.number},returned`;
    const blocked = await make.json<{ rows: { ok: boolean; error: string | null }[] }>(
      await api.post("orders/import", { data: { csv: restock, commit: false } }),
    );
    expect(blocked.rows[0].ok).toBe(false);
    expect(blocked.rows[0].error).toContain("qaytarib bo'lmaydi");
    expect((await api.post("orders/import", { data: { csv: restock, commit: true } })).status()).toBe(422);
    expect((await make.json<{ status: string }>(await api.get(`orders/${back.id}`))).status).toBe("shipped");
    expect(await make.stock(warehouse.id, product)).toMatchObject({ quantity: 10, reserved: 0 });

    const over = await make.json<{ id: number; number: string }>(
      await api.post("orders", {
        data: { client_id: client.id, warehouse_id: warehouse.id, items: [{ product_id: product.id, quantity: 100 }] },
      }),
    );
    const overCsv = `${over.number},confirmed`;
    expect((await make.json<{ rows: { ok: boolean }[] }>(await api.post("orders/import", { data: { csv: overCsv, commit: false } }))).rows[0].ok).toBe(
      true,
    );
    expect((await api.post("orders/import", { data: { csv: overCsv, commit: true } })).status()).toBe(409);
    expect((await make.json<{ status: string }>(await api.get(`orders/${over.id}`))).status).toBe("new");
    expect(await make.stock(warehouse.id, product)).toMatchObject({ quantity: 10, reserved: 0 });
  });
});
