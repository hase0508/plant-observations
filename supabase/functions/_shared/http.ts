import { createClient } from "npm:@supabase/supabase-js@2.121.0";
import { ApiError } from "./plantnet.js";

const allowedOrigin = Deno.env.get("APP_ORIGIN") || "";

function cors(request: Request) {
  const origin = request.headers.get("origin") || "";
  const headers: Record<string, string> = {
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };
  if (!allowedOrigin || origin === allowedOrigin || /^http:\/\/localhost(?::\d+)?$/.test(origin)) {
    headers["Access-Control-Allow-Origin"] = origin || allowedOrigin || "*";
  }
  return headers;
}

export function json(request: Request, status: number, body: unknown) {
  return new Response(JSON.stringify(body), {
    status, headers: { ...cors(request), "Content-Type": "application/json", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" },
  });
}

export function checked<T>(result: { data: T; error: unknown }): T {
  if (result.error) throw new ApiError("The database operation could not be completed.", 500);
  return result.data;
}

export function serverClient() {
  const url = Deno.env.get("SUPABASE_URL");
  const secretKeys = Deno.env.get("SUPABASE_SECRET_KEYS");
  let secret = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (secretKeys) {
    try { secret = JSON.parse(secretKeys).default || secret; } catch { /* legacy fallback */ }
  }
  if (!url || !secret) throw new ApiError("Server configuration is incomplete.", 503);
  return createClient(url, secret, { auth: { persistSession: false, autoRefreshToken: false } });
}

export async function authenticate(request: Request) {
  const token = request.headers.get("authorization")?.match(/^Bearer (.+)$/i)?.[1];
  if (!token) throw new ApiError("Sign in to continue.", 401);
  const admin = serverClient();
  // The trusted user ID comes only from Supabase Auth.
  const { data, error } = await admin.auth.getUser(token);
  if (error || !data.user) throw new ApiError("Your session has expired. Please sign in again.", 401);
  return { admin, user: data.user };
}

export async function limitedForm(request: Request): Promise<FormData> {
  const type = request.headers.get("content-type") || "";
  if (!type.startsWith("multipart/form-data")) throw new ApiError("Expected multipart form data.");
  const maxSize = 4 * 1024 * 1024;
  if (Number(request.headers.get("content-length")) > maxSize) throw new ApiError("Request is too large.", 413);
  if (!request.body) throw new ApiError("Missing request body.");
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > maxSize) { await reader.cancel(); throw new ApiError("Request is too large.", 413); }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
  try { return await new Request("https://app.invalid/", { method: "POST", body: bytes, headers: { "Content-Type": type } }).formData(); }
  catch { throw new ApiError("Invalid multipart form."); }
}

export function handler(operation: (request: Request) => Promise<Response>) {
  return async (request: Request) => {
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors(request) });
    if (request.method !== "POST") return json(request, 405, { error: "Method not allowed." });
    const origin = request.headers.get("origin");
    if (origin && !cors(request)["Access-Control-Allow-Origin"]) return json(request, 403, { error: "Origin not allowed." });
    try { return await operation(request); }
    catch (error) {
      return json(request, error instanceof ApiError ? error.status : 500, {
        error: error instanceof ApiError ? error.message : "The request could not be completed.",
      });
    }
  };
}

export function validUuid(value: unknown): value is string {
  return typeof value === "string" && /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(value);
}
