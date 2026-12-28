// Build a self-contained demo file from the same readable source modules.
// No npm installation or external bundling package is needed.
import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = fileURLToPath(new URL("../frontend/", import.meta.url));
const read = name => readFile(path.join(root, name), "utf8");
const photos = await Promise.all(["cherry", "maple", "dandelion", "fern"].map(async name =>
  "data:image/jpeg;base64," + (await readFile(path.join(root, "assets/plants", name + ".jpg"))).toString("base64")));
const world = JSON.parse(await read("assets/vendor/world.geojson"));
const places = JSON.parse(await read("assets/vendor/places.json"));
const runtimeModules = [
  "config.js", "icons.js", "sample-data.js", "model.js", "cluster.js",
  "demo-store.js", "remote-store.js", "map.js", "media.js", "views.js", "app.js",
];
let modules = "const modules = {};\n";
for (const file of runtimeModules) {
  let code = await read("js/" + file);
  const exports = [];
  code = code.replace(/^import\s+\{([\s\S]*?)\}\s+from\s+"\.\/([^"]+)";\s*$/gm,
    (_, bindings, dependency) => `const {${bindings}} = modules[${JSON.stringify(dependency)}];`);
  code = code.replace(/^export\s+(async\s+)?(function|const|let|class)\s+([\w$]+)/gm,
    (_, asyncKeyword = "", kind, name) => { exports.push(name); return `${asyncKeyword}${kind} ${name}`; });
  modules += `modules[${JSON.stringify(file)}] = (() => {\n${code}\nreturn { ${exports.join(", ")} };\n})();\n`;
}
let html = await read("index.html");
const css = await read("styles/app.css");
const leafletCss = await read("assets/vendor/leaflet.css");
const leafletJs = await read("assets/vendor/leaflet.js");
function escapeScript(source) { return source.replace(/<\/script/gi, "<\\/script"); }
html = html
  .replace('<link rel="stylesheet" href="assets/vendor/leaflet.css">', () => "<style>" + leafletCss + "</style>")
  .replace('<link rel="stylesheet" href="styles/app.css">', () => "<style>" + css + "</style>")
  .replace('<script defer src="assets/vendor/leaflet.js"></script>', () => "<script>" + escapeScript(leafletJs) + "</script>")
  .replace('<script defer src="assets/vendor/supabase.js"></script>', "")
  .replace('<script type="module" src="js/app.js"></script>', "")
  .replace("</body>", () => "<script>window.__PLANT_OFFLINE__ = " + escapeScript(JSON.stringify({ photos, world, places })) +
    ";\n" + escapeScript(modules) + "</script>\n</body>");
const output = process.argv[2] || fileURLToPath(new URL("../../Plant-observations-demo.html", import.meta.url));
await writeFile(output, html);
console.log("Offline demo saved: " + output);
