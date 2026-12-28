import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { createServerClient, connectDeveloper } from "./developer-account.mjs";
import { publicConfig } from "./public-config.mjs";
import { normalizeName } from "../frontend/js/model.js";

function checked({ data, error }) {
  if (error) throw new Error("操作に失敗しました。更新して再確認してください。");
  return data;
}

function connectAdmin() {
  const cli = fileURLToPath(new URL("../../../work/supabase-cli/supabase.exe", import.meta.url));
  const ref = new URL(publicConfig().supabaseUrl).hostname.split(".")[0];
  const keys = JSON.parse(execFileSync(cli, ["projects", "api-keys", "--remote=" + ref, "--reveal", "-o", "json"],
    { encoding: "utf8", windowsHide: true, stdio: ["ignore", "pipe", "ignore"] }));
  const key = keys.find(item => item.name === "service_role")?.api_key;
  if (!key) throw new Error("Supabase CLI login required.");
  return createServerClient(key);
}

export function createAdminStore() {
  const db = connectAdmin();
  const bucket = db.storage.from("plant-photos");
  let identifier;
  const picture = row => ({ ...row, photo: bucket.getPublicUrl(row.image_path).data.publicUrl });
  const newest = query => query.order("created_at", { ascending: false }).order("id", { ascending: false });
  const getObservation = async id => picture(checked(await db.from("observation_feed").select("*").eq("id", id).single()));
  async function review(request, expected, name, candidate) {
    checked(await db.rpc("review_correction", {
      p_id: request.id, p_expected: expected, p_name: name,
      p_common: candidate?.commonName || name, p_taxonomy: candidate?.taxonomyKey || null,
      p_score: candidate?.score ?? null,
    }));
  }
  return {
    async list({ page = 0, queue = "feedback" }) {
      const start = page * 40;
      const query = queue === "corrections"
        ? db.from("correction_requests").select("*,profiles(username)", { count: "exact" }).eq("status", "pending")
        : db.from("feedback").select("*,profiles(username)", { count: "exact" });
      const result = await newest(query).range(start, start + 39);
      return { items: checked(result), total: result.count };
    },
    async observations({ page = 0 }) {
      const result = await newest(db.from("observation_feed").select("*", { count: "exact" })).range(page * 200, page * 200 + 199);
      return { items: checked(result).map(picture), total: result.count };
    },
    async observation({ id }) { return getObservation(id); },
    async deleteFeedback({ id }) { checked(await db.from("feedback").delete().eq("id", id)); },
    async deleteObservation({ id }) {
      const row = checked(await db.from("observations").select("user_id").eq("id", id).maybeSingle())
        || checked(await db.from("pending_photo_deletions").select("user_id").eq("observation_id", id).single());
      const path = checked(await db.rpc("remove_observation", { p_id: id, p_user: row.user_id }));
      if (!path) throw new Error("既に削除されています。");
      checked(await bucket.remove([path]));
      checked(await db.from("pending_photo_deletions").delete().eq("observation_id", id));
    },
    async review({ id, action, expected, name }) {
      const request = checked(await db.from("correction_requests").select("*").eq("id", id).eq("status", "pending").single());
      if (action === "reject") {
        await review(request, null, null);
        return "提案を却下しました。";
      }
      if (action === "manual") {
        const corrected = name.trim().replace(/\s+/g, " ");
        if (corrected.length > 120 || !corrected.includes(" ") || !/^[\p{L}][\p{L} .\-×]+$/u.test(corrected)) {
          throw new Error("学名を入力してください。");
        }
        await review(request, expected, corrected);
        return "学名を変更しました。";
      }
      if (action !== "ai" || !request.proposed_name) throw new Error("AIチェックには修正後の学名が必要です。");
      const row = await getObservation(request.observation_id);
      if (row.species_id !== expected) throw new Error("投稿が更新されています。再読み込みしてください。");
      const image = checked(await bucket.download(row.image_path));
      identifier ??= await connectDeveloper();
      const { candidates } = await identifier.identify(image);
      const best = candidates[0];
      if (!best) return "候補なし。変更せず保留しました。";
      const result = best.scientificName + "（" + (best.score * 100).toFixed(1) + "%）";
      if (best.score < 0.8 || normalizeName(best.scientificName) !== normalizeName(request.proposed_name)) {
        return result + "。提案を自動反映せず保留しました。";
      }
      await review(request, expected, best.scientificName, best);
      return result + " を反映しました。";
    },
  };
}
