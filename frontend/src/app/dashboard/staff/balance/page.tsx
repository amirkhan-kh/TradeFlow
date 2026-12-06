import { redirect } from "next/navigation";

export default function EmployeeBalancePage() {
  redirect("/dashboard/staff?tab=balance");
}
