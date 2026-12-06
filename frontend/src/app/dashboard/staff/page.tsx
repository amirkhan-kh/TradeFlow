import { StaffView } from "@/features/staff/StaffView";

export default async function StaffPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const { tab } = await searchParams;
  const initial = tab === "roles" || tab === "kpi" || tab === "tasks" || tab === "balance" || tab === "allocation" ? tab : "staff";
  return <StaffView tab={initial} />;
}
