import { config } from "./config.js";
import { createDemoStore } from "./demo-store.js";

// Only real photo identification needs a remote session. Keep it separate from the normal account.
export async function createJudgeStore() {
  const store = await createDemoStore("plant-observation-judge-v1");
  if (config.localJudge) return { ...store, judge: true };
  let client;
  return {
    ...store, judge: true,
    async identify(image) {
      client ??= window.supabase.createClient(config.supabaseUrl, config.supabasePublishableKey, {
        auth: { storageKey: "plant-judge-session", detectSessionInUrl: false },
      });
      const current = await client.auth.getSession();
      if (current.error) throw new Error("Could not verify the demo session. Try again.");
      if (!current.data.session) {
        const { error } = await client.auth.signInAnonymously();
        if (error) throw new Error("Live identification is unavailable. Use a sample photo or enter a name.");
      }
      const form = new FormData();
      form.append("image", image, "plant.jpg");
      const { data, error } = await client.functions.invoke("identify", { body: form });
      if (error) throw new Error("Identification unavailable. Try a sample photo or enter a name.");
      return data;
    },
  };
}
