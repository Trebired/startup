import assert from "node:assert/strict";

import packageJson from "../../package.json"with { type: "json" };
import { emitStartupMessage } from "#index";

function presetBase() {
  return {
    forVersion: packageJson.version,
    product: { name: "Verify", version: "9.9.9" },
    requirements: { ports: [{ defaultValue: 3210, env: "PORT" }] },
  };
}

function emitLines(captureLogger, config, key, data = {}) {
  const logs = [];
  emitStartupMessage({ config, logger: captureLogger(logs) }, key, data);
  return logs.map((event) => event.message);
}

async function verifyMessagePresets(captureLogger) {
  const { normalizeConfig } = await import("../../dist/config/index.js");
  const { resolvePrimaryOrigins } = await import("../../dist/ports.js");
  const emit = (config, key, data) => emitLines(captureLogger, config, key, data);

  const untouched = normalizeConfig(presetBase());
  assert.deepEqual(emit(untouched, "welcome", { startupMs: 1250 }), ["Welcome to Verify 9.9.9"]);
  assert.deepEqual(
    emit(untouched, "ready", { port: 42, startupMs: 1250 }),
    ["Server is ready on port 42. Startup took 1.25s."],
  );
  assert.equal(untouched.messages.ready.level, "success");

  const origins = resolvePrimaryOrigins(untouched, { PORT: "3000" });
  assert.equal(origins.origin, "http://localhost:3000");
  assert.equal(origins.loopbackOrigin, "http://localhost:3000");

  const raw = presetBase();
  raw.messages = { ready: { preset: "raw" }, welcome: { preset: "minimal" } };
  const rawConfig = normalizeConfig(raw);
  assert.deepEqual(emit(rawConfig, "ready", origins), ["Server ready :: http://localhost:3000"]);
  assert.deepEqual(emit(rawConfig, "welcome"), ["Verify 9.9.9"]);
  assert.equal(rawConfig.messages.welcome.level, "info", "preset carries its own level");

  const banner = presetBase();
  banner.messages = { welcome: { preset: "banner" } };
  assert.deepEqual(emit(normalizeConfig(banner), "welcome"), ["Verify 9.9.9", "Starting…"]);

  const overridden = presetBase();
  overridden.messages = { ready: { level: "warn", preset: "raw", text: ["Custom {port}"] } };
  const overriddenConfig = normalizeConfig(overridden);
  assert.deepEqual(emit(overriddenConfig, "ready", { port: 9 }), ["Custom 9"]);
  assert.equal(overriddenConfig.messages.ready.level, "warn");

  const bogus = presetBase();
  bogus.messages = { ready: { preset: "nope" } };
  assert.throws(() => normalizeConfig(bogus), /has no preset "nope"/u);

  assert.deepEqual(emit(rawConfig, "ready", {}), []);
}

export { verifyMessagePresets };
