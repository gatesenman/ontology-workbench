import http from "node:http";
import { promises as fs } from "node:fs";
import path from "node:path";
import { randomBytes, timingSafeEqual } from "node:crypto";
import { createPreviewRuntime } from "./runtime.js";

const MAX_BODY = 28 * 1024 * 1024;
export async function startPreview(options: {
  dataDirectory: string;
  staticDirectory: string;
  port: number;
  localBundleDirectory?:string;
}) {
  const metadata = JSON.parse(
    await fs.readFile(new URL("../../package.json", import.meta.url), "utf8"),
  ) as { version: string };
  const runtime = await createPreviewRuntime(options.dataDirectory, {
    version: metadata.version,
    localBundleDirectory:options.localBundleDirectory,
  });
  const service = runtime.service;
  const token = randomBytes(32).toString("hex");
  let origin = "";
  let host = "";
  let cookieName = "";
  const server = http.createServer(async (req, res) => {
    const security = {
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
      "Cross-Origin-Resource-Policy": "same-origin",
      "X-Frame-Options": "DENY",
      "Cache-Control": "no-store",
      "Content-Security-Policy":
        "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
    };
    const respond = (
      status: number,
      body: string,
      contentType = "application/json; charset=utf-8",
    ) => {
      res.writeHead(status, { ...security, "Content-Type": contentType });
      res.end(body);
    };
    if (req.headers.host !== host) {
      respond(403, '{"error":"host rejected"}');
      return;
    }
    if (req.url === "/api/execute" && req.method === "POST") {
      const supplied =
        req.headers.cookie
          ?.split(";")
          .map((s) => s.trim())
          .find((s) => s.startsWith(cookieName + "="))
          ?.slice(cookieName.length + 1) || "";
      if (
        req.headers.origin !== origin ||
        !/^[0-9a-f]{64}$/.test(supplied) ||
        !timingSafeEqual(Buffer.from(supplied), Buffer.from(token)) ||
        req.headers["content-type"] !== "application/json"
      ) {
        respond(403, '{"error":"origin or session rejected"}');
        return;
      }
      const chunks: Buffer[] = [];
      let size = 0;
      try {
        for await (const chunk of req) {
          const data = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
          size += data.length;
          if (size > MAX_BODY) {
            respond(413, '{"error":"request too large"}');
            return;
          }
          chunks.push(data);
        }
        const input: unknown = JSON.parse(
          Buffer.concat(chunks).toString("utf8"),
        );
        respond(200, JSON.stringify(await service.execute(input)));
      } catch {
        if (!res.headersSent) respond(400, '{"error":"invalid request"}');
      }
      return;
    }
    if (req.method !== "GET") {
      respond(405, '{"error":"method rejected"}');
      return;
    }
    try {
      const url = new URL(req.url || "/", origin);
      if (url.origin !== origin) {
        respond(403, "{}");
        return;
      }
      const pathname = decodeURIComponent(url.pathname);
      const root = path.resolve(options.staticDirectory);
      const filename = path.resolve(
        root,
        `.${pathname === "/" ? "/index.html" : pathname}`,
      );
      if (!filename.startsWith(root + path.sep)) {
        respond(403, "{}");
        return;
      }
      const ext = path.extname(filename);
      const types: Record<string, string> = {
        ".html": "text/html; charset=utf-8",
        ".js": "text/javascript; charset=utf-8",
        ".css": "text/css; charset=utf-8",
        ".svg": "image/svg+xml",
        ".png": "image/png",
        ".ico": "image/vnd.microsoft.icon",
        ".ttf": "font/ttf",
      };
      if (!types[ext]) {
        respond(404, "{}");
        return;
      }
      const body = await fs.readFile(filename);
      res.writeHead(200, {
        ...security,
        "Content-Type": types[ext],
        ...(pathname === "/"
          ? {
              "Set-Cookie": `${cookieName}=${token}; HttpOnly; SameSite=Strict; Path=/api`,
            }
          : {}),
      });
      res.end(body);
    } catch {
      respond(404, '{"error":"not found"}');
    }
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(options.port, "127.0.0.1", () => resolve());
  });
  const address = server.address();
  if (!address || typeof address === "string")
    throw new Error("Cannot determine preview address");
  host = `127.0.0.1:${address.port}`;
  origin = `http://${host}`;
  cookieName = `ontology_preview_${address.port}`;
  return {
    server,
    url: origin,
    close: async () => {
      await runtime.shutdown();
      await new Promise<void>((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve())),
      );
    },
  };
}
