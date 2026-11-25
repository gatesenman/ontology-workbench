// Test-only IPC bridge, never shipped. Run main-process code in a real Node realm, not jsdom.
import { readFile } from "node:fs/promises";
import { createInterface } from "node:readline";
import { createRuntime } from "../dist-node-v10/core/bootstrap.js";
globalThis.fetch = async () => {
  throw new Error("Networking is forbidden by the DOM test harness");
};
const runtime = await createRuntime(process.argv[2], {
  version: JSON.parse(await readFile(new URL("../package.json", import.meta.url), "utf8")).version,
});
const lines = createInterface({ input: process.stdin });
lines.on("line", (line) => {
  void (async () => {
    const { id, command } = JSON.parse(line);
    process.stdout.write(
      JSON.stringify({ id, result: await runtime.service.execute(command) }) +
        "\n",
    );
  })();
});
process.stdout.write(JSON.stringify({ ready: true }) + "\n");
for (const signal of ["SIGTERM", "SIGINT"])
  process.on(signal, () => {
    lines.close();
    void runtime.shutdown().then(() => process.exit(0));
  });
