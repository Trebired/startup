import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import packageJson from "../../package.json"with { type: "json" };
import { emitStartupEvent } from "#index";

const PRESET_SOURCE = `import { defineConfig } from "@trebired/startup/config";

export default defineConfig({
  forVersion: "${packageJson.version}",
  logs: {
    ready: { level: "success", on: "ready", text: ["Server is ready on port {port}. Startup took {duration}."] },
    welcome: { level: "success", on: "ready", text: ["Welcome to {product.name} {product.version}"] },
  },
});
`;

const PROJECT_SOURCE = `import { defineConfig } from "@trebired/startup/config";

export default defineConfig({
  forVersion: "${packageJson.version}",
  presets: { use: ["@verify/presets/startup/preset_01"] },
  product: { name: "Verify", version: "9.9.9" },
  logs: { ready: { enabled: false, on: "ready" }, welcome: { on: "ready", text: "Hello {product.name}" } },
});
`;

function presetBase() {
  return {
    forVersion: packageJson.version,
    product: { name: "Verify", version: "9.9.9" },
    requirements: { ports: [{ defaultValue: 3210, env: "PORT" }] },
  };
}

function emitLines(captureLogger, config, event, data = {}) {
  const logs = [];
  emitStartupEvent({ config, logger: captureLogger(logs) }, event, data);
  return logs.map((event) => event.message);
}

async function writeFile(file, source) {
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, source);
}

async function createPresetProject() {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "startup-presets-"));
  const presetRoot = path.join(root, "node_modules", "@verify", "presets");
  await writeFile(path.join(presetRoot, "package.json"), JSON.stringify({
        config: { organization: { name: "verify" } },
        name: "@verify/presets",
  }));
  await writeFile(path.join(presetRoot, ".verify", "startup", "preset_01", "config.ts"), PRESET_SOURCE);
  await writeFile(path.join(root, ".trebired", "startup", "config.ts"), PROJECT_SOURCE);
  return root;
}

async function verifyConfigPresets(captureLogger) {
  const { loadConfig, loadConfigSync } = await import("../../dist/config/index.js");
  const root = await createPresetProject();
  try {
    const loaded = await loadConfig(root);
    const emit = (key, data) => emitLines(captureLogger, loaded.config, key, data);
    assert.deepEqual(emit("ready", { port: 42 }), ["Hello Verify"], "the project's own text wins and its disabled log stays quiet");
    assert.equal(loaded.config.logs.welcome.level, "success", "the preset's level stays");
    assert.deepEqual(emit("starting"), [], "a log fires only on its own event");
    assert.equal(loaded.dependencies.length, 2, "the preset file is a config dependency");
    assert.throws(() => loadConfigSync(root), /only loadConfig\(\) applies/u);
  } finally {
    await fs.rm(root, { force: true, recursive: true });
  }
}

async function verifyLogPresets(captureLogger) {
  const { normalizeConfig } = await import("../../dist/config/index.js");
  const { resolvePrimaryOrigins } = await import("../../dist/ports.js");
  const emit = (config, key, data) => emitLines(captureLogger, config, key, data);

  const bare = normalizeConfig(presetBase());
  assert.deepEqual(emit(bare, "ready", { port: 42 }), [], "startup carries no log text of its own");

  const origins = resolvePrimaryOrigins(bare, { PORT: "3000" });
  assert.equal(origins.origin, "http://localhost:3000");
  assert.equal(origins.loopbackOrigin, "http://localhost:3000");

  const own = presetBase();
  own.logs = { anything: { level: "warn", on: "agent-lost", text: ["Custom {port}"] } };
  const ownConfig = normalizeConfig(own);
  assert.deepEqual(emit(ownConfig, "agent-lost", { port: 9 }), ["Custom 9"], "the app names its logs and events");
  assert.equal(ownConfig.logs.anything.level, "warn");
  assert.deepEqual(emit(ownConfig, "agent-lost", {}), [], "a line with an unresolved placeholder is skipped");

  assert.throws(() => normalizeConfig({ ...presetBase(), messages: {} }), /messages were split/u);
  assert.throws(() => normalizeConfig({ ...presetBase(), logs: { x: { text: "a" } } }), /logs\.x\.on is required/u);
  assert.throws(() => normalizeConfig({ ...presetBase(), responses: { x: { text: "a" } } }), /responses\.x\.on is required/u);
  assert.throws(() => normalizeConfig({ ...presetBase(), presets: { use: [] } }), /presets are applied by loadConfig/u);

  await verifyConfigPresets(captureLogger);
}

export { verifyLogPresets };
