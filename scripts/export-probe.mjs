import { promises as fs } from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import initSqlJs from "sql.js";
import {
  importNative,
  exportNative,
} from "../dist-node-v10/core/interchange.js";
import { importSqlite } from "../dist-node-v10/core/sqlite.js";
const require = createRequire(import.meta.url);
const output = path.resolve("../evidence/desktop-fixtures");
await fs.mkdir(output, { recursive: true });
const SQL = await initSqlJs({
  locateFile: () => require.resolve("sql.js/dist/sql-wasm.wasm"),
  useOldExtensionFunctions: false,
});
const db = new SQL.Database();
db.run(
  "CREATE TABLE customers(id INTEGER PRIMARY KEY, name TEXT NOT NULL); CREATE TABLE orders(id INTEGER PRIMARY KEY, customer_id INTEGER REFERENCES customers(id), amount REAL); INSERT INTO customers VALUES(1, 'SYNTHETIC_ROW_EXCLUDED');",
);
const bytes = db.export();
db.close();
await fs.writeFile(path.join(output, "synthetic-sales.sqlite"), bytes);
const sqlite = await importSqlite(bytes, "synthetic-sales");
await fs.writeFile(
  path.join(output, "sqlite-export.yaml"),
  exportNative(sqlite.model).text,
);
const nativeFile = path.join(output, "upstream-native.yaml");
try {
  const model = importNative(await fs.readFile(nativeFile));
  await fs.writeFile(
    path.join(output, "upstream-native-roundtrip.yaml"),
    exportNative(model).text,
  );
} catch (error) {
  if (error.code !== "ENOENT") throw error;
}
process.stdout.write(
  "Created synthetic SQLite fixture and native YAML compatibility artifacts. No external services.\n",
);
