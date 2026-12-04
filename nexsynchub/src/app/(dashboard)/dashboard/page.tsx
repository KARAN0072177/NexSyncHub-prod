import { redirect } from "next/navigation";
import { getAuthSession } from "@/lib/auth";
import { getUserDashboardData } from "@/lib/dashboard-data";
import DashboardClient from "./DashboardClient";

export default async function DashboardPage() {
  const session = await getAuthSession();

  if (!session?.user?.id) {
    redirect("/login");
  }

  const { workspaces, dashboard } = await getUserDashboardData(session.user.id, {
    includeRecentActivity: false,
  });

  return (
    <DashboardClient
      initialWorkspaces={workspaces}
      initialDashboard={dashboard}
    />
  );
}
