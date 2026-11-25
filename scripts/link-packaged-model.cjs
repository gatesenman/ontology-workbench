// Keep one immutable cached GGUF inode while packaging both platforms. No downloads.
const fs = require('node:fs/promises');
const path = require('node:path');
module.exports = async ({ appOutDir, packager }) => {
  const source = path.join(packager.projectDir, 'local-bundle/packaged/models');
  const destination = path.join(appOutDir, 'resources/local-inference/models');
  await fs.mkdir(destination, { recursive: true });
  for (const entry of await fs.readdir(source, { withFileTypes: true })) {
    if (!entry.isFile()) throw new Error('Expected flat, immutable model cache');
    const target = path.join(destination, entry.name);
    await fs.link(path.join(source, entry.name), target);
  }
};
