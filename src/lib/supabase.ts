import { createClient } from "@supabase/supabase-js";

// Javni ključ (anon) je varen v brskalniku: dostop do podatkov omejujejo pravila RLS v bazi.
export const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL ?? "http://localhost",
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "manjka-kljuc",
);

export const supabaseConfigured = Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
