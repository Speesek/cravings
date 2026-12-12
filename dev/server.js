// Local server: serves public/ and runs api/*.js the same way Vercel does.
// Run: MOCK=1 node dev/server.js   (offline fakes)   or set real keys in your shell.
import http from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".webmanifest": "application/manifest+json" };
const routes = {};

export function start(port = +process.env.PORT || 8787) {
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, "http://x");
    try {
      if (url.pathname.startsWith("/api/")) {
        const name = url.pathname.slice(5).replace(/[^a-z]/g, "");
        if (!routes[name]) routes[name] = (await import(join(root, "api", name + ".js"))).default;
        return await routes[name](req, res);
      }
      let p = normalize(decodeURIComponent(url.pathname)).replace(/^(\.\.[/\\])+/, "");
      if (p === "/" || !extname(p)) p = "/index.html";
      const file = join(root, "public", p);
      const data = await readFile(file);
      res.writeHead(200, { "Content-Type": TYPES[extname(file)] || "application/octet-stream" }); res.end(data);
    } catch (e) {
      if (e.code === "ENOENT" || e.code === "ERR_MODULE_NOT_FOUND") { res.writeHead(404); res.end("Not found"); }
      else { console.error(e); res.writeHead(500); res.end("Server error"); }
    }
  });
  return new Promise(r => server.listen(port, () => { console.log("Cravings running at http://localhost:" + port + (process.env.MOCK === "1" ? " (offline mock mode)" : "")); r(server); }));
}
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) start();
