import { redirect } from "next/navigation";

export default function TeamKpiPage() {
  redirect("/dashboard/staff?tab=kpi");
}
