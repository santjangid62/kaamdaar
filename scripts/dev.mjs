/**
 * Local dev launcher: Next.js dev server + a LAN-facing proxy.
 *
 * On Windows, `next dev` binds only to 127.0.0.1 even with `-H 0.0.0.0`.
 * Phones on the same Wi-Fi then cannot reach the backend. This script starts
 * Next on 127.0.0.1:54138 and forwards 0.0.0.0:54137 (HTTP + WebSocket) to it,
 * so web, emulator and real devices all use port 54137.
 */
import http from "node:http";
import net from "node:net";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

// Freebuff Desktop injects NODE_OPTIONS that force Node to listen on loopback
// only, which blocks phones on the LAN. Re-run this script without it.
if ((process.env.NODE_OPTIONS ?? "").includes("node-loopback")) {
  const env = { ...process.env };
  delete env.NODE_OPTIONS;
  const child = spawn(process.execPath, [fileURLToPath(import.meta.url)], { stdio: "inherit", env });
  child.on("exit", (code) => process.exit(code ?? 0));
  process.on("SIGINT", () => child.kill("SIGINT"));
  process.on("SIGTERM", () => child.kill("SIGTERM"));
  await new Promise(() => {});
}

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const LISTEN_PORT = 54137;
const NEXT_PORT = 54138;

const nextBin = path.join(root, "node_modules", "next", "dist", "bin", "next");
const child = spawn(process.execPath, [nextBin, "dev", "--webpack", "-H", "127.0.0.1", "-p", String(NEXT_PORT)], {
  cwd: root,
  stdio: "inherit",
  env: { ...process.env, PORT: String(NEXT_PORT) },
});

function shutdown() {
  child.kill();
  process.exit(0);
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
child.on("exit", (code) => process.exit(code ?? 0));

const server = http.createServer((req, res) => {
  const proxyReq = http.request(
    {
      host: "127.0.0.1",
      port: NEXT_PORT,
      method: req.method,
      path: req.url,
      headers: req.headers,
    },
    (proxyRes) => {
      res.writeHead(proxyRes.statusCode || 502, proxyRes.headers);
      proxyRes.pipe(res);
    },
  );
  proxyReq.on("error", () => {
    res.writeHead(502, { "Content-Type": "text/plain" });
    res.end("Dev server is still starting. Please retry.");
  });
  req.pipe(proxyReq);
});

server.on("upgrade", (req, socket, head) => {
  const upstream = net.connect(NEXT_PORT, "127.0.0.1", () => {
    let raw = `${req.method || "GET"} ${req.url} HTTP/1.1\r\n`;
    for (const [key, value] of Object.entries(req.headers)) {
      if (value === undefined) continue;
      raw += `${key}: ${Array.isArray(value) ? value.join(", ") : value}\r\n`;
    }
    raw += "\r\n";
    upstream.write(raw);
    if (head?.length) upstream.write(head);
    upstream.pipe(socket);
    socket.pipe(upstream);
  });
  upstream.on("error", () => socket.destroy());
  socket.on("error", () => upstream.destroy());
});

server.listen(LISTEN_PORT, "0.0.0.0", () => {
  console.log(`Kaamdaar local server ready on http://localhost:${LISTEN_PORT} (LAN: port ${LISTEN_PORT})`);
});
