import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { runInThisContext } from "node:vm";
import { publicConfig } from "./public-config.mjs";
const config = publicConfig();
import { createRemoteStore } from "../frontend/js/remote-store.js";

export function createServerClient(key) {
  const sdk = readFileSync(new URL("../frontend/assets/vendor/supabase.js", import.meta.url), "utf8");
  const { createClient } = runInThisContext("(() => {" + sdk + "\nreturn supabase;})()");
  return createClient(config.supabaseUrl, key, {
    auth: { persistSession: false, detectSessionInUrl: false, autoRefreshToken: true },
  });
}

export async function connectDeveloper() {
  const script = [
    "$ErrorActionPreference='Stop'",
    "$file=Join-Path $PWD '../../work/developer-account.dpapi'",
    "$secret=(Get-Content $file -Raw).Trim() | ConvertTo-SecureString",
    "[System.Net.NetworkCredential]::new('', $secret).Password",
  ].join("; ");
  const identity = JSON.parse(execFileSync("pwsh.exe", ["-NoProfile", "-Command", script], {
    cwd: new URL("../", import.meta.url), encoding: "utf8",
  }));
  const client = createServerClient(config.supabasePublishableKey);
  const store = createRemoteStore(client);
  const profile = await store.signIn(identity.email, identity.password);
  if (profile.id !== identity.id) throw new Error("Unexpected developer account.");
  if (profile.username === "Explorer " + identity.id.slice(0, 4)) await store.rename("Developer");
  return store;
}
