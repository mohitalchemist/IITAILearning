import { createClient } from "@supabase/supabase-js";

// Browser-safe settings only: the project URL and the PUBLISHABLE key.
// Never put the secret/service key in frontend code.
const url = import.meta.env.VITE_SUPABASE_URL;
const publishableKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

// null when not configured, so the app falls back to built-in demo data.
export const supabase = url && publishableKey ? createClient(url, publishableKey) : null;
