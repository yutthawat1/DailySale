import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { isSupabaseConfigured } from "@/lib/db";
import { AppShell } from "@/components/AppShell";
import { ChartsWorkspace } from "@/components/ChartsWorkspace";

export const dynamic = "force-dynamic";

export default async function ChartsPage() {
  const user = await getSessionUser();
  if (!user) {
    redirect("/login");
  }

  return (
    <AppShell user={user} isDemoMode={!isSupabaseConfigured()}>
      <ChartsWorkspace user={user} />
    </AppShell>
  );
}
