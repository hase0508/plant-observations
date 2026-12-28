import { readFileSync, existsSync } from "node:fs";
import { config as defaults } from "../frontend/js/config.js";

export function publicConfig({ pages = false } = {}) {
  const local = new URL("config.local.json", import.meta.url);
  const settings = !pages && existsSync(local) ? JSON.parse(readFileSync(local, "utf8")) : {};
  const supabaseUrl = process.env.SUPABASE_URL || settings.supabaseUrl || "";
  const supabasePublishableKey = process.env.SUPABASE_PUBLISHABLE_KEY || settings.supabasePublishableKey || "";
  if (!pages && !supabaseUrl && !supabasePublishableKey) return defaults;
  if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(supabaseUrl) ||
      !/^sb_publishable_[A-Za-z0-9_-]+$/.test(supabasePublishableKey)) {
    throw new Error("Set SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY. Only a publishable key is accepted.");
  }
  return { ...defaults, supabaseUrl, supabasePublishableKey };
}
