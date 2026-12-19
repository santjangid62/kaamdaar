/**
 * Serves the built debug APKs on the local network with direct download links.
 * Run it in a normal terminal (outside Freebuff Desktop), then open the
 * printed URL on the phone (same Wi-Fi).
 *
 *   node scripts/serve-apks.mjs
 */
import http from "node:http";
import { promises as fs, createReadStream } from "node:fs";
import path from "node:path";
import os from "node:os";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PORT = Number(process.env.APK_PORT || 54140);
const files = {
  "/kaamdaar-customer.apk": {
    file: path.join(root, "apps/customer_app/build/app/outputs/flutter-apk/app-release.apk"),
    label: "Kaamdaar Customer app (APK)",
  },
  "/kaamdaar-provider.apk": {
    file: path.join(root, "apps/provider_app/build/app/outputs/flutter-apk/app-release.apk"),
    label: "Kaamdaar Provider app (APK)",
  },
};

function lanIps() {
  const ips = [];
  for (const list of Object.values(os.networkInterfaces())) {
    for (const ni of list ?? []) {
      if (ni.family === "IPv4" && !ni.internal) ips.push(ni.address);
    }
  }
  return ips;
}
const ips = lanIps();
const host = ips[0] || "127.0.0.1";

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
  if (url.pathname === "/" || url.pathname === "/index.html") {
    const links = Object.entries(files)
      .map(([route, info]) => `<li style="margin:14px 0"><a href="${route}" style="font-size:20px;color:#FF7A00;font-weight:700;text-decoration:none">${info.label}</a><div style="color:#9aa;font-size:13px;margin-top:4px">http://${host}:${PORT}${route}</div></li>`)
      .join("");
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    res.end(`<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>Kaamdaar app downloads</title></head>
<body style="font-family:system-ui,sans-serif;background:#1c2126;color:#f4f4f4;padding:28px;max-width:640px;margin:auto">
<h1 style="font-size:22px">Kaamdaar app downloads</h1>
<p style="color:#aaa;font-size:14px">Tap a link on your phone to download the APK. Allow "Install unknown apps" when Android asks.</p>
<ul style="list-style:none;padding:0">${links}</ul>
<p style="color:#7c8690;font-size:12px;margin-top:28px">Server is running on port ${PORT}. Keep this terminal open while downloading.</p>
</body></html>`);
    return;
  }
  const entry = files[url.pathname];
  if (!entry) {
    res.writeHead(404, { "Content-Type": "text/plain" });
    res.end("Not found");
    return;
  }
  try {
    const stat = await fs.stat(entry.file);
    res.writeHead(200, {
      "Content-Type": "application/vnd.android.package-archive",
      "Content-Length": stat.size,
      "Content-Disposition": `attachment; filename="${path.basename(url.pathname)}"`,
      "Cache-Control": "no-store",
    });
    createReadStream(entry.file).pipe(res);
  } catch {
    res.writeHead(404, { "Content-Type": "text/plain" });
    res.end("APK not built yet. Run: flutter build apk --debug --dart-define=API_BASE=...");
  }
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(`Kaamdaar APK server running.`);
  for (const [route, info] of Object.entries(files)) {
    console.log(`  ${info.label}: http://${host}:${PORT}${route}`);
  }
});
