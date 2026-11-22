import assert from "node:assert/strict";

import packageJson from "../../package.json"with { type: "json" };
import { createStartupRuntime, listenStrict } from "#index";

async function freePort() {
  const http = await import("node:http");
  const probe = http.createServer();
  await new Promise((resolve) => probe.listen(0, "127.0.0.1", resolve));
  const port = probe.address().port;
  await new Promise((resolve) => probe.close(resolve));
  return port;
}

async function read(port) {
  const response = await fetch(`http://127.0.0.1:${port}/`).catch (() => null);
  return response ? [response.status, await response.text()] : ["refused"];
}

async function readUpgrade(port) {
  const http = await import("node:http");
  return await new Promise((resolve) => {
      const req = http.request({
          headers: { Connection: "Upgrade", "Sec-WebSocket-Key": "dGhlIHNhbXBsZSBub25jZQ==", "Sec-WebSocket-Version": "13", Upgrade: "websocket" },
          host: "127.0.0.1",
          port,
      });
      req.on("upgrade", (res, socket) => {
          socket.destroy();
          resolve(res.statusCode);
      });
      req.on("response", (res) => {
          res.resume();
          resolve(res.statusCode);
      });
      req.on("error", () => resolve("error"));
      req.end();
  });
}

function responseConfig(port, responses) {
  return {
    bootstrap: {},
    forVersion: packageJson.version,
    lifecycle: { shutdownSignals: ["SIGINT"], shutdownTimeoutMs: 200 },
    product: { name: "Verify", version: "9.9.9" },
    requirements: { ports: [{ host: "127.0.0.1", value: port }] },
    responses,
  };
}

async function runBoot(captureLogger, responses, afterListen = async() => {}) {
  const http = await import("node:http");
  const port = await freePort();
  const seen = [];
  const app = http.createServer((_req, res) => res.end("app"));
  app.on("upgrade", (_req, socket) => socket.end("HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n\r\n"));
  const handle = await createStartupRuntime({
      bindSignals: false,
      config: responseConfig(port, responses),
      logger: captureLogger([]),
      respondDuringBoot: true,
      bootstrap: {
        subsystems: [{
            id: "service",
            async bootstrap() {
              seen.push(await read(port));
              await listenStrict(app, { host: "127.0.0.1", port });
            },
        }],
      },
  });
  await handle.runtime.bootstrap();
  seen.push(await read(port));
  await afterListen(handle, port, seen);
  await new Promise((resolve) => app.close(resolve));
  return seen;
}

const STARTING = { on: "starting", text: ["Starting {product.name}"], until: "ready" };

async function verifyStartupResponses(captureLogger) {
  assert.deepEqual(await runBoot(captureLogger, { boot: STARTING }), [[503, "Starting Verify\n"], [200, "app"]]);
  assert.deepEqual(
    await runBoot(captureLogger, { boot: { ...STARTING, text: ["{product.name} {product.version}", "Starting…"] } }),
    [[503, "Verify 9.9.9\nStarting…\n"], [200, "app"]],
  );
  assert.deepEqual(await runBoot(captureLogger, { boot: { ...STARTING, enabled: false } }), [["refused"], [200, "app"]]);
  assert.deepEqual(await runBoot(captureLogger, {}), [["refused"], [200, "app"]], "no response, no boot server");

  const lost = {
    boot: STARTING,
    lost: { on: "agent-lost", retryAfter: 5, status: 503, text: "{product.name} lost its {part}", until: "agent-back" },
  };
  const seen = await runBoot(captureLogger, lost, async(handle, port, out) => {
      handle.emit("agent-lost", { part: "agent" });
      out.push(await read(port), await readUpgrade(port));
      handle.emit("agent-back");
      out.push(await read(port), await readUpgrade(port));
  });
  assert.deepEqual(seen, [[503, "Starting Verify\n"], [200, "app"], [503, "Verify lost its agent\n"], 503, [200, "app"], 101]);
}

export { verifyStartupResponses };
