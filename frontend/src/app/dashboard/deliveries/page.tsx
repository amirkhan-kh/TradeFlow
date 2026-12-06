import { LogisticsHub } from "@/features/deliveries/LogisticsHub";

export default async function DeliveriesPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const { status } = await searchParams;
  return <LogisticsHub initialStatus={status} />;
}
