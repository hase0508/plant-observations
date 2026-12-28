import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { createServer } from "node:http";
import { fileURLToPath } from "node:url";

const work = new URL("../../../work/mobile-preview/", import.meta.url);
const require = createRequire(import.meta.url);

function open(url) {
  spawn("rundll32.exe", ["url.dll,FileProtocolHandler", url], { windowsHide: true, stdio: "ignore" });
}

export async function launch(bridge, port) {
  console.log("Developer mode. Keep this window open. Press Ctrl+C to stop.");
  process.on("SIGINT", () => process.exit(0));
  if (!process.argv.includes("--mobile")) {
    open(bridge.invite());
    return;
  }
  const qr = require(fileURLToPath(new URL("package/qrcode.js", work)))(0, "M");
  const tunnel = spawn(fileURLToPath(new URL("cloudflared.exe", work)), [
    "tunnel", "--no-autoupdate", "--protocol", "http2", "--url", "http://127.0.0.1:" + port,
  ], { windowsHide: true, stdio: ["ignore", "ignore", "pipe"] });
  process.on("exit", () => tunnel.kill());
  tunnel.on("exit", () => process.exit(1));
  let output = "";
  tunnel.stderr.on("data", chunk => {
    output += chunk;
    const url = output.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/);
    if (!url || !output.includes("Registered tunnel connection")) return;
    tunnel.stderr.removeAllListeners("data");
    tunnel.stderr.resume();
    const invite = bridge.invite(url[0]);
    qr.addData(invite);
    qr.make();
    const page = `<!doctype html><meta charset="utf-8"><title>Plant Dev</title>
      <style>body{text-align:center;font:18px system-ui;color:#244c38;margin:6vh auto}</style>
      <h1>Plant Dev</h1><p>スマホでQRコードを読み取ってください。10分間、1回だけ使えます。</p>
      ${qr.createImgTag(8, 32)}<p>接続中はこのPCの起動ウィンドウを開いたままにしてください。</p>
      <a href="${bridge.invite()}">PCで開く</a>`;
    // The invitation page is on a separate loopback-only port, outside the tunnel.
    const local = createServer((request, response) => {
      if (request.headers.host !== "127.0.0.1:4176" || request.url !== "/") {
        response.writeHead(404);
        return response.end();
      }
      response.writeHead(200, {
        "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store",
        "Content-Security-Policy": "default-src 'none'; img-src data:; style-src 'unsafe-inline'; frame-ancestors 'none'",
      });
      response.end(page);
    });
    local.listen(4176, "127.0.0.1", () => {
      console.log("QR code ready. Open http://127.0.0.1:4176/");
      open("http://127.0.0.1:4176/");
    });
    setTimeout(() => local.close(), 10 * 60_000).unref();
  });
}
