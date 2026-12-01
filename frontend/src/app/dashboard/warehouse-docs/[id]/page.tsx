import { WarehouseDocDetail } from "@/features/warehouse-docs/WarehouseDocDetail";

export default async function WarehouseDocPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <WarehouseDocDetail id={Number(id)} />;
}
