import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { getBangkokToday } from "@/lib/constants";
import { getRepo, isSupabaseConfigured } from "@/lib/db";
import { AppShell } from "@/components/AppShell";
import { DailySalesWorkspace } from "@/components/DailySalesWorkspace";

export const dynamic = "force-dynamic";

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const qs = new URLSearchParams();
  let isRecovery = false;
  for (const [key, value] of Object.entries(sp)) {
    const first = Array.isArray(value) ? value[0] : value;
    if (typeof first === "string" && first) {
      qs.set(key, first);
    }
  }
  if (
    (qs.get("token_hash") && qs.get("type") === "recovery") ||
    qs.get("code") ||
    qs.get("demo_token")
  ) {
    isRecovery = true;
  }
  if (isRecovery) {
    redirect(`/reset-password?${qs.toString()}`);
  }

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
