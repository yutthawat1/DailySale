import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { getBangkokToday } from "@/lib/constants";
import { getRepo, isSupabaseConfigured } from "@/lib/db";
import { AppShell } from "@/components/AppShell";
import { DailySalesWorkspace } from "@/components/DailySalesWorkspace";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const user = await getSessionUser();
  if (!user) {
    redirect("/login");
  }

  const today = getBangkokToday();
  const initialData = await getRepo().getDailySales(today, user);

  return (
    <AppShell user={user} isDemoMode={!isSupabaseConfigured()}>
      <DailySalesWorkspace
        user={user}
        initialDate={today}
        initialData={initialData}
      />
    </AppShell>
  );
}
