import path from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { startPreview } from "./server.js";
const root = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../..",
);
const port = z.coerce
  .number()
  .int()
  .min(1024)
  .max(65535)
  .default(4380)
  .parse(process.env.WORKBENCH_PREVIEW_PORT);
const preview = await startPreview({
  port,
  localBundleDirectory:path.join(root,"local-bundle/packaged"),
  dataDirectory: path.join(root, ".preview-data-v10"),
  staticDirectory: path.join(root, "dist-v10"),
});
process.stdout.write(
  `Development browser preview: ${preview.url}\nData directory: ${path.join(root, ".preview-data-v10")}\nPreview only; not the Electron GUI or production deployment.\n`,
);
for (const signal of ["SIGTERM", "SIGINT"])
  process.on(signal, () => {
    void preview.close().then(() => process.exit(0));
  });
