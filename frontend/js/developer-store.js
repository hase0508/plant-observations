// Only application operations cross the bridge. Supabase sessions stay on the PC.
export async function createDeveloperStore() {
  const code = location.hash.slice(1);
  if (code) {
    history.replaceState(null, "", location.pathname);
    const result = await fetch("/dev/pair", { method: "POST", body: code });
    if (!result.ok) throw new Error("Pairing expired. Restart the developer launcher.");
  }

  async function call(operation, args = [], image) {
    const body = new FormData();
    body.set("args", JSON.stringify(args));
    if (image) body.set("image", image, "plant.jpg");
    const response = await fetch("/dev/" + operation, { method: "POST", body });
    if (response.status === 401) throw new Error("Open the developer link from your PC to connect this device.");
    const result = await response.json();
    if (!response.ok) throw new Error(result.error);
    return result.data;
  }
  return {
    mode: "live", developer: true,
    getUser: () => call("getUser"),
    listSpecies: () => call("listSpecies"),
    listObservations: filters => call("listObservations", [filters]),
    getObservation: id => call("getObservation", [id]),
    mapGroups: (...args) => call("mapGroups", args),
    getProfile: id => call("getProfile", [id]),
    rename: name => call("rename", [name]),
    toggleSocial: (...args) => call("toggleSocial", args),
    proposeCorrection: (...args) => call("proposeCorrection", args),
    sendFeedback: feedback => call("sendFeedback", [feedback]),
    deleteObservation: id => call("deleteObservation", [id]),
    identify: image => call("identify", [], image),
    publish: ({ image, imageUrl, ...metadata }) => call("publish", [metadata], image),
  };
}
