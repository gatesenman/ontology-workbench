import { it, expect } from "vitest";
import {
  startGuiFixture,
  FIXTURE_MODEL,
  FIXTURE_TOKEN,
} from "../scripts/gui-fixture-server.mjs";
import { demoModel } from "../dist-node-v10/core/demo.js";
import { tablesOf } from "../dist-node-v10/core/model.js";
import { metadataOf, requestBody } from "../dist-node-v10/core/ai/provider.js";
it("development fixture binds loopback, returns labeled synthetic terms and rejects non-demo content", async () => {
  const f = await startGuiFixture(0);
  try {
    expect(f.server.address().address).toBe("127.0.0.1");
    const table = tablesOf(demoModel())[0];
    const body = await requestBody(FIXTURE_MODEL, metadataOf(table, []), "");
    const send = (b) =>
      fetch(f.url + "/chat/completions", {
        method: "POST",
        headers: {
          Authorization: "Bearer " + FIXTURE_TOKEN,
          "Content-Type": "application/json",
        },
        body: b,
      });
    const good = await send(body);
    expect(good.status).toBe(200);
    expect((await good.json()).choices[0].message.content).toContain(
      "非真实 AI",
    );
    const altered = JSON.parse(body);
    const input = JSON.parse(altered.messages[1].content);
    input.table.name = "not_a_synthetic_table";
    altered.messages[1].content = JSON.stringify(input);
    expect((await send(JSON.stringify(altered))).status).toBe(422);
    const rejected = await fetch(f.url.replace("/v1", "/health"), {
      headers: { Origin: "https://untrusted.invalid" },
    });
    expect(rejected.status).toBe(403);
  } finally {
    await f.close();
  }
});
