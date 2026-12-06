import { redirect } from "next/navigation";

export default function AgentAllocationPage() {
  redirect("/dashboard/staff?tab=allocation");
}
