// server-runner.mjs — run via Electron utilityProcess.fork()
// Loads the Nitro/TanStack Start server bundle and serves it on port 3719.
import { createServer } from "http";
import { fileURLToPath, pathToFileURL } from "url";
import path from "path";
import fs from "fs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Manually load .env since dotenv might not be installed
try {
  const envPath = path.join(__dirname, "..", ".env");
  if (fs.existsSync(envPath)) {
    const envFile = fs.readFileSync(envPath, "utf-8");
    envFile.split(/\r?\n/).forEach(line => {
      const match = line.match(/^\s*([\w.-]+)\s*=\s*(.*)?\s*$/);
      if (match) {
        const key = match[1];
        let val = match[2] || "";
        // Remove quotes if present
        val = val.replace(/^(['"`])(.*)\1$/, "$2");
        if (!process.env[key]) process.env[key] = val;
      }
    });
    console.log("[runner] Loaded .env file");
  }
} catch (e) {
  console.log("[runner] Failed to load .env:", e.message);
}

const publicDir = path.join(__dirname, "..", ".output", "public");
const serverPath = path.join(__dirname, "..", ".output", "server", "index.mjs");

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript",
  ".mjs": "application/javascript",
  ".css": "text/css",
  ".json": "application/json",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".ico": "image/x-icon",
  ".svg": "image/svg+xml",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".map": "application/json",
  ".txt": "text/plain",
};

function serveStatic(reqPath) {
  if (!reqPath || reqPath === "/") reqPath = "/index.html";
  // Strip query string
  const qIdx = reqPath.indexOf("?");
  if (qIdx !== -1) reqPath = reqPath.slice(0, qIdx);

  let filePath = path.join(publicDir, reqPath);
  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    filePath = path.join(publicDir, "index.html");
  }
  if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
    const ext = path.extname(filePath).toLowerCase();
    return {
      body: fs.readFileSync(filePath),
      contentType: MIME[ext] || "application/octet-stream",
    };
  }
  return null;
}

async function main() {
  if (!fs.existsSync(serverPath)) {
    console.error("[runner] .output/server/index.mjs not found at:", serverPath);
    process.exit(1);
  }

  let entry;
  try {
    const serverUrl = pathToFileURL(serverPath).href;
    console.log("[runner] Importing Nitro module from:", serverUrl);
    const mod = await import(serverUrl);
    entry = mod.default ?? mod;
    console.log("[runner] Nitro module loaded. Keys:", Object.keys(entry));
  } catch (e) {
    console.error("[runner] Failed to import Nitro module:", e);
    process.exit(1);
  }

  // env.ASSETS — Cloudflare Worker asset binding
  const env = {
    ASSETS: {
      fetch: async (assetReqOrUrl) => {
        try {
          let reqPath;
          if (typeof assetReqOrUrl === "string") {
            reqPath = new URL(assetReqOrUrl).pathname;
          } else {
            reqPath = new URL(assetReqOrUrl.url).pathname;
          }
          const result = serveStatic(reqPath);
          if (result) {
            return new Response(result.body, {
              headers: { "Content-Type": result.contentType },
            });
          }
        } catch (e) {
          console.error("[runner] ASSETS.fetch error:", e.message);
        }
        return new Response("Not found", { status: 404 });
      },
    },
  };

  // Cloudflare ExecutionContext stub
  const ctx = {
    waitUntil: () => {},
    passThroughOnException: () => {},
  };

  const server = createServer(async (req, res) => {
    const url = req.url || "/";

    // Serve static assets directly (faster, no SSR overhead)
    if (
      url.startsWith("/_app/") ||
      url.startsWith("/assets/") ||
      url.match(/\.(js|mjs|css|png|jpg|ico|svg|woff2?|ttf|map)(\?|$)/)
    ) {
      const result = serveStatic(url);
      if (result) {
        res.statusCode = 200;
        res.setHeader("Content-Type", result.contentType);
        res.setHeader("Cache-Control", "public, max-age=31536000");
        res.end(result.body);
        return;
      }
    }

    try {
      const fullUrl = "http://127.0.0.1:3719" + url;
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const body =
        req.method !== "GET" && req.method !== "HEAD"
          ? Buffer.concat(chunks)
          : undefined;

      const headers = new Headers();
      for (const [k, v] of Object.entries(req.headers)) {
        if (v != null) {
          headers.set(k, Array.isArray(v) ? v.join(", ") : String(v));
        }
      }

      const fetchHandler = typeof entry.fetch === "function" ? entry.fetch : entry;
      const webReq = new Request(fullUrl, { method: req.method, headers, body });
      const webRes = await fetchHandler.call(entry, webReq, env, ctx);

      res.statusCode = webRes.status;
      webRes.headers.forEach((v, k) => res.setHeader(k, v));
      const buf = await webRes.arrayBuffer();
      res.end(Buffer.from(buf));
    } catch (err) {
      console.error("[runner] Request handler error:", err.message);
      // Fallback to static for SSR errors
      const result = serveStatic(url);
      if (result) {
        res.statusCode = 200;
        res.setHeader("Content-Type", result.contentType);
        res.end(result.body);
      } else {
        res.statusCode = 500;
        res.end("Server Error: " + err.message);
      }
    }
  });

  server.listen(3719, "127.0.0.1", () => {
    console.log("[runner] HTTP server ready on http://127.0.0.1:3719");
    // Signal parent (main process) that server is ready
    if (process.parentPort) {
      process.parentPort.postMessage({ type: "ready", port: 3719 });
    }
  });

  server.on("error", (e) => {
    if (e.code === "EADDRINUSE") {
      console.warn("[runner] Port 3719 already in use, signalling ready anyway");
      if (process.parentPort) {
        process.parentPort.postMessage({ type: "ready", port: 3719 });
      }
    } else {
      console.error("[runner] Server error:", e);
    }
  });
}

main();
