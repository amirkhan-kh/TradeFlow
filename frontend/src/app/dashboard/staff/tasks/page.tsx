import { redirect } from "next/navigation";

export default function TeamTasksPage() {
  redirect("/dashboard/staff?tab=tasks");
}
