import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { isSupabaseConfigured } from "@/lib/db";
import { AppShell } from "@/components/AppShell";
import { DailySalesWorkspace } from "@/components/DailySalesWorkspace";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const user = await getSessionUser();
  if (!user) {
    redirect("/login");
  }

  return (
    <AppShell user={user} isDemoMode={!isSupabaseConfigured()}>
      <DailySalesWorkspace user={user} />
    </AppShell>
  );
}
