// DEVELOPMENT ONLY. Excluded from production packaging. Synthetic responses, no model.
import http from "node:http";
import { fileURLToPath } from "node:url";
import { isDeepStrictEqual } from "node:util";
import { demoModel } from "../dist-node-v10/core/demo.js";
import { tablesOf } from "../dist-node-v10/core/model.js";
import { metadataOf, requestBody } from "../dist-node-v10/core/ai/provider.js";
export const FIXTURE_MODEL = "ontology-synthetic-fixture-v1";
export const FIXTURE_TOKEN = "SYNTHETIC_GUI_FIXTURE_ONLY"; // Public marker, NOT a real credential.
const models = [
  FIXTURE_MODEL,
  "ontology-synthetic-slow-v1",
  "ontology-synthetic-error-v1",
];
export async function startGuiFixture(port = 4322) {
  let accepted = 0,
    rejected = 0;
  let expectedHost = "";
  const model = demoModel();
  const server = http.createServer(async (req, res) => {
    const reply = (status, object) => {
      res.writeHead(status, {
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
        "X-Ontology-Synthetic-Fixture": "true",
      });
      res.end(JSON.stringify(object));
    };
    if (
      req.headers.host !== expectedHost ||
      req.headers.origin ||
      req.socket.remoteAddress !== "127.0.0.1"
    ) {
      rejected++;
      reply(403, {
        error: "Fixture is loopback-only, without browser CORS access.",
      });
      return;
    }
    if (req.method === "GET" && req.url === "/health") {
      reply(200, {
        fixture: true,
        syntheticOnly: true,
        accepted,
        rejected,
        models,
        outboundNetworking: false,
      });
      return;
    }
    if (
      req.method !== "POST" ||
      req.url !== "/v1/chat/completions" ||
      req.headers.authorization !== `Bearer ${FIXTURE_TOKEN}`
    ) {
      rejected++;
      reply(403, {
        error: "Use only the documented synthetic protocol marker.",
      });
      return;
    }
    try {
      const chunks = [];
      let size = 0;
      for await (const chunk of req) {
        size += chunk.length;
        if (size > 131072) {
          reply(413, { error: "Fixture request too large" });
          return;
        }
        chunks.push(chunk);
      }
      const body = JSON.parse(Buffer.concat(chunks).toString());
      if (!models.includes(body.model))
        throw new Error("Unsupported synthetic model");
      const input = JSON.parse(body.messages?.[1]?.content ?? "null");
      if (!input || !["", "仅合成演示验收"].includes(input.business_context))
        throw new Error("Only fixed synthetic context accepted");
      const table = tablesOf(model).find((t) => t.id === input.table?.table_id);
      if (!table) throw new Error("Not built-in synthetic metadata");
      const fks = model.data_layer.foreign_keys.filter((f) =>
        table.columns.some((c) => c.id === f.source_column_id),
      );
      const variants = [metadataOf(table, []), metadataOf(table, fks)];
      const valid = await Promise.all(
        variants.map(async (t) =>
          isDeepStrictEqual(
            JSON.parse(
              await requestBody(body.model, t, input.business_context),
            ),
            body,
          ),
        ),
      );
      if (!valid.some(Boolean))
        throw new Error("Non-synthetic or modified payload refused");
      accepted++;
      if (body.model === "ontology-synthetic-error-v1") {
        reply(429, { error: "SYNTHETIC 429; no model or payment service" });
        return;
      }
      const output = {
        terms: [
          {
            name:
              table.name === "customers"
                ? "客户（协议合成，非真实 AI）"
                : "订单（协议合成，非真实 AI）",
            description:
              "仅用于桌面 GUI 协议验收的固定合成响应；未运行真实模型。",
            attributes: table.columns.map((c) => ({
              source_column: c.id,
              display_name: c.name,
              description: "固定合成字段说明，不是模型推断",
            })),
          },
        ],
      };
      const timer = setTimeout(
        () =>
          reply(200, {
            id: "synthetic-fixture-only",
            model: body.model,
            choices: [
              {
                finish_reason: "stop",
                message: { content: JSON.stringify(output) },
              },
            ],
          }),
        body.model === "ontology-synthetic-slow-v1" ? 8000 : 1600,
      );
      res.on("close", () => clearTimeout(timer));
    } catch {
      rejected++;
      reply(422, {
        error:
          "Only exact built-in demo schema and fixed synthetic context are accepted. Raw input was not logged.",
      });
    }
  });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", resolve);
  });
  expectedHost = `127.0.0.1:${server.address().port}`;
  return {
    url: `http://${expectedHost}/v1`,
    server,
    close: () =>
      new Promise((r) => {
        server.closeAllConnections();
        server.close(r);
      }),
  };
}
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const fixture = await startGuiFixture();
  process.stdout.write(
    JSON.stringify(
      {
        url: fixture.url,
        health: fixture.url.replace("/v1", "/health"),
        model: FIXTURE_MODEL,
        public_non_secret_marker: FIXTURE_TOKEN,
        notice:
          "SYNTHETIC ONLY. No real model, no outbound networking, rejects non-demo input. Not shipped or auto-started by production app.",
      },
      null,
      2,
    ) + "\n",
  );
  for (const signal of ["SIGTERM", "SIGINT"])
    process.on(signal, () => {
      void fixture.close().then(() => process.exit(0));
    });
}
