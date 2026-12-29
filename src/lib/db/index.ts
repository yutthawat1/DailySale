import type { DataRepository } from "./interface";
import { localRepo } from "./local-repo";
import { supabaseRepo } from "./supabase-repo";

export function isSupabaseConfigured(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY &&
      process.env.SUPABASE_SERVICE_ROLE_KEY
  );
}

export function getRepo(): DataRepository {
  return isSupabaseConfigured() ? supabaseRepo : localRepo;
}

export { AppError } from "./interface";
