import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { getBangkokToday } from "@/lib/constants";
import { getRepo, isSupabaseConfigured } from "@/lib/db";
import { AppShell } from "@/components/AppShell";
import { ChartsWorkspace } from "@/components/ChartsWorkspace";

export const dynamic = "force-dynamic";

export default async function ChartsPage() {
  const user = await getSessionUser();
  if (!user) {
    redirect("/login");
  }

  const today = getBangkokToday();
  const initialData = await getRepo().getChartsData({
    date: today,
    days: user.role === "user" || user.role === "mg" ? 7 : 30,
    rowId: "fixed_sales",
    shift: "total",
    shiftMetricRowId: "fixed_sales",
    viewer: user,
  });

  return (
    <AppShell user={user} isDemoMode={!isSupabaseConfigured()}>
      <ChartsWorkspace user={user} initialData={initialData} />
    </AppShell>
  );
}
