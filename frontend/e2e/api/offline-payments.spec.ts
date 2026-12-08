import { expect, test } from "../fixtures";

function requestId(tag: string) {
  return `opy-${tag}`.slice(0, 64);
}

test.describe("API · offline payment sync", () => {
  test("[API-OPY][S1] the same client_request_id posts one payment", async ({ api, make }) => {
    const { warehouse, product, client } = await make.scene(10, 10000);
    const order = await make.order(client.id, warehouse.id, [{ product_id: product.id, quantity: 2 }]);
    expect((await make.status(order.id, "confirmed")).status()).toBe(200);
    expect((await make.status(order.id, "shipped")).status()).toBe(200);
    expect(Number((await make.clientRow(client.id)).balance)).toBe(20000);

    const rid = requestId(make.tag());
    const body = { client_id: client.id, amount: 5000, method: "cash", order_id: order.id, client_request_id: rid };
    const first = await api.post("payments", { data: body });
    expect(first.status()).toBe(201);
    const created = await make.json<{ id: number; amount: number; client_request_id: string; client_id: number }>(first);
    expect(created).toMatchObject({ amount: 5000, client_request_id: rid, client_id: client.id });
    expect(Number((await make.clientRow(client.id)).balance)).toBe(15000);

    const second = await api.post("payments", { data: body });
    expect(second.status()).toBe(200);
    const replay = await make.json<{ id: number; amount: number; client_request_id: string }>(second);
    expect(replay).toMatchObject({ id: created.id, amount: 5000, client_request_id: rid });
    expect(Number((await make.clientRow(client.id)).balance)).toBe(15000);

    const listed = await make.json<{ items: { id: number; client_request_id: string | null }[] }>(
      await api.get(`payments?q=${encodeURIComponent(String(client.name))}&limit=20`),
    );
    expect(listed.items.filter((row) => row.client_request_id === rid)).toHaveLength(1);
  });

  test("[API-OPY][S2] validation failure leaves no row; same id then succeeds; new id also works", async ({ api, make }) => {
    const client = await make.client();
    const rid = requestId(make.tag());
    const bad = await api.post("payments", {
      data: { client_id: client.id, amount: 0, method: "cash", client_request_id: rid },
    });
    expect(bad.status()).toBe(422);
    expect(Number((await make.clientRow(client.id)).balance)).toBe(0);
    const afterFail = await make.json<{ items: { client_request_id?: string | null }[] }>(
      await api.get(`payments?q=${encodeURIComponent(String(client.name))}&limit=20`),
    );
    expect(afterFail.items.some((row) => row.client_request_id === rid)).toBe(false);

    const created = await make.json<{ id: number; client_request_id: string; amount: number }>(
      await api.post("payments", {
        data: { client_id: client.id, amount: 3000, method: "card", client_request_id: rid },
      }),
    );
    expect(created).toMatchObject({ client_request_id: rid, amount: 3000 });
    expect(Number((await make.clientRow(client.id)).balance)).toBe(-3000);

    const other = requestId(`n-${make.tag()}`);
    expect(
      (
        await api.post("payments", {
          data: { client_id: client.id, amount: 1000, method: "transfer", client_request_id: other },
        })
      ).status(),
    ).toBe(201);
    expect(Number((await make.clientRow(client.id)).balance)).toBe(-4000);
  });

  test("[API-OPY][S3] guest 401; auditor 403; balance fields from client are ignored", async ({ api, apiAs, make }) => {
    const client = await make.client();
    const guest = await apiAs(null);
    expect(
      (
        await guest.post("payments", {
          data: { client_id: client.id, amount: 1000, method: "cash", client_request_id: requestId(`g-${make.tag()}`) },
        })
      ).status(),
    ).toBe(401);

    const auditor = await apiAs("auditor1");
    expect(
      (
        await auditor.post("payments", {
          data: { client_id: client.id, amount: 1000, method: "cash", client_request_id: requestId(`a-${make.tag()}`) },
        })
      ).status(),
    ).toBe(403);

    const rid = requestId(make.tag());
    const paid = await make.json<{ id: number; amount: number; client_id: number }>(
      await api.post("payments", {
        data: {
          client_id: client.id,
          amount: 2500,
          method: "cash",
          client_request_id: rid,
          balance: -999999,
          client_balance: 0,
        },
      }),
    );
    expect(paid.amount).toBe(2500);
    expect(Number((await make.clientRow(client.id)).balance)).toBe(-2500);
  });
});
