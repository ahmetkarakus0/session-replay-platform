import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(__dirname, "..");
const port = Number(process.env.PORT) || 8080;

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".map": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".json": "application/json; charset=utf-8",
};

function resolveFile(urlPath) {
  if (urlPath === "/" || urlPath === "") {
    return path.join(root, "demo", "index.html");
  }
  if (urlPath === "/sdk.js") {
    return path.join(root, "dist", "sdk.js");
  }
  // allow /demo/* and /dist/*
  const cleaned = path.normalize(urlPath).replace(/^(\.\.[/\\])+/, "");
  if (cleaned.startsWith("/demo/") || cleaned.startsWith("\\demo\\")) {
    return path.join(root, cleaned.slice(1));
  }
  if (cleaned.startsWith("/dist/") || cleaned.startsWith("\\dist\\")) {
    return path.join(root, cleaned.slice(1));
  }
  return path.join(root, "demo", cleaned.replace(/^[/\\]/, ""));
}

const server = http.createServer((req, res) => {
  try {
    const url = new URL(req.url ?? "/", `http://127.0.0.1:${port}`);
    const filePath = resolveFile(url.pathname);
    if (!filePath.startsWith(root)) {
      res.writeHead(403).end("Forbidden");
      return;
    }
    if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
      res.writeHead(404).end("Not found");
      return;
    }
    const ext = path.extname(filePath);
    res.writeHead(200, {
      "Content-Type": MIME[ext] ?? "application/octet-stream",
      "Cache-Control": "no-store",
    });
    fs.createReadStream(filePath).pipe(res);
  } catch (err) {
    res.writeHead(500).end(String(err));
  }
});

server.listen(port, () => {
  console.log(`SDK demo at http://localhost:${port}/`);
  console.log(`Serving sdk.js from ${path.join(root, "dist", "sdk.js")}`);
});
