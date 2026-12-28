import { config } from "./config.js";
import { createDemoStore } from "./demo-store.js";

// The public demo never creates a user or writes to the community database.
export async function createJudgeStore() {
  const store = await createDemoStore("plant-observation-judge-v1");
  if (config.localJudge) return { ...store, judge: true };
  return {
    ...store, judge: true,
    async identify(image) {
      const form = new FormData();
      form.append("image", image, "plant.jpg");
      const response = await fetch(config.supabaseUrl + "/functions/v1/judge-identify", {
        method: "POST", headers: { apikey: config.supabasePublishableKey }, body: form,
      });
      const data = await response.json();
      if (!response.ok) throw new Error(response.status === 429
        ? "Daily demo limit reached. Try a sample photo or enter a name."
        : "Identification unavailable. Try a sample photo or enter a name.");
      return data;
    },
  };
}
