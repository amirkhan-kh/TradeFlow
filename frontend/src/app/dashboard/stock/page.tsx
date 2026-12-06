import { StockHub } from "@/features/stock/StockHub";

export default async function StockPage({ searchParams }: { searchParams: Promise<{ warehouse_id?: string; low?: string }> }) {
  const { warehouse_id, low } = await searchParams;
  return <StockHub initialWarehouse={warehouse_id} initialLow={low === "true"} />;
}
