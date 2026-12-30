# @trebired/startup

Generic startup shell for Trebired applications.

This package owns config loading, requirements, preflight checks, startup timing, early stop behavior, shutdown binding, startup events, and the configured logs and responses they fire. Callers own product-specific hooks, domain subsystems, server creation, and termination policy.

## Install

Runtime support: Bun 1+.

```sh
bun i @trebired/startup
```

## Quick Start

```ts
import { runStartup } from "@trebired/startup";

await runStartup({
  config: {
    forVersion: "0.5.0",
    requirements: {
      process: { root: true },
    },
  },
  bootstrap: {
    subsystems: [
      {
        id: "app",
        async bootstrap() {
          return null;
        },
      },
    ],
  },
});
```

## Concepts

### Startup Boundary

Startup owns the whole boot of an application: config, requirements, timing, events, logs and responses around it, and the bootstrap lifecycle runner inside it, which brings subsystems up in dependency order and shuts them down in reverse. It used to be the separate `@trebired/bootstrap` package.

### Requirements

Requirements are structured checks for environment values, paths, URLs, PostgreSQL connections, ports, and process identity. Checks return structured results and do not terminate directly.

A value can be required in a set format. `characters` lists characters and ranges, and `generate: true` lets startup make the value when it is missing or in another format:

```ts
requirements: {
  values: [
    { env: "INSTANCE", format: { prefix: "I_", characters: "A-Z0-9", length: 8 }, generate: true },
  ],
},
```

`settleRequiredValues(config, { env, logger })` writes the generated values to the configured env file and the process env, logs each key with its old and new value, and returns them. `runStartup()` calls it before checking requirements; an app that checks requirements itself calls it once the env is loaded and before anything reads those values. A value in another format that startup may not generate fails the check with `startup-value-format-mismatch`.

## Configuration

Configure startup through `.trebired/startup/config.ts`:

```ts
import { defineConfig } from "@trebired/startup/config";

export default defineConfig({
  forVersion: "0.5.0",
  requirements: {
    env: {
      required: ["DATA_DIR", "LOG_DIR"],
    },
  },
});
```

### Presets

`presets.use` loads shared config the same way `@trebired/frontend` and Code Discipline do. A name carries the package, the tool and the preset, and the project's own config overrides the preset key by key:

```ts
export default defineConfig({
  forVersion: "0.10.0",
  presets: {
    use: ["@trebired/configs/startup/preset_01"],
  },
  logs: {
    ready: { enabled: false, on: "ready" },
  },
});
```

`loadConfig()` and the runtime apply presets. `loadConfigSync()` refuses a config that declares them unless it is given `ignorePresets: true`, which reads only the project file's own keys, and `applyStartupPresets()` applies them to a config object.

### Logs and Responses

Startup carries no text of its own and knows no message names. The config holds two separate maps, and the app names every entry:

- `logs` are lines written to the logger. Each takes `on`, `text` (one line or several), `level`, `metadata` and `enabled`.
- `responses` are plain text sent to clients in place of the application. Each takes `on`, `until`, `text`, `status` (503 by default), `retryAfter` in seconds (1 by default) and `enabled`.

```ts
export default defineConfig({
  forVersion: "0.10.0",
  logs: {
    welcome: { level: "success", on: "ready", text: "Welcome to {product.name} {product.version}" },
    agentLost: { level: "fail", on: "agent-lost", text: "The agent stopped answering." },
  },
  responses: {
    booting: { on: "starting", until: "ready", text: "{product.name} is starting. Try again shortly." },
    agentLost: { on: "agent-lost", until: "agent-back", retryAfter: 5, text: "{product.name} cannot reach its agent." },
  },
});
```

Every entry fires on its `on` event, which is required. The runtime emits four events itself:

- `starting` when bootstrap begins;
- `ready` when bootstrap ends, unless the app emitted `ready` itself during bootstrap;
- `failed` when bootstrap throws;
- `stopping` when shutdown is requested, by a signal or by `shutdownController.request()`.

The app emits any other event with `handle.emit(event, data)`, or with `emitStartupEvent({ config, logger }, event, data)` where it has no handle. The data fills the placeholders: `{product.name}`, `{product.version}`, `{port}`, `{ports}`, `{origin}`, `{origins}`, `{loopbackOrigin}`, `{duration}`, `{startupMs}` and any key the event passes. A line with a placeholder that has no value is skipped. `templateData` on the runtime options is merged into every event the runtime emits.

A response stays active from its `on` event until one of its `until` events. While one is active, the server given to `listenStrict()` answers every request with its status, `Retry-After` and text, and refuses every WebSocket upgrade with the same status. When several are active, the one that started last is answered. `guardStartupServer(server)` does the same for a server that listens without `listenStrict()`, and `activeStartupResponse()` returns the active response or `null`.

## Runtime

`runStartup()` loads config, runs early boot actions, checks requirements, executes bootstrap subsystems, emits the runtime events, and binds shutdown signals. High-level runtime termination happens only through caller-provided hooks.

### Answering During Boot

`createStartupRuntime({ respondDuringBoot: true })` answers the primary port while bootstrap runs, so any client, a browser, `curl` or a health check, reads the active response instead of a refused connection. The port opens only when a response is active once `starting` has fired; with no response for `starting`, nothing listens. `listenStrict()` closes this server before the application server listens on that port, and the runtime closes it when bootstrap ends, whether it succeeded or failed. A boot server that cannot bind is logged and skipped; the application's own listen reports the conflict.

## Bootstrap

`createBootstrap()` is the lifecycle runner under `runStartup()`, and it works on its own too: it brings subsystems up in dependency order, tracks readiness and availability, degrades before shutdown and tears owned resources down in reverse order. `bootstrap()` is the one-shot directory scan loader. Both read the `bootstrap` and `lifecycle` sections of `.trebired/startup/config.ts`, the project file's own keys without its presets; options passed in code win over the file. `runStartup()` passes the sections from the full config, presets applied.

### Lifecycle Model

The runtime exposes explicit lifecycle states:

- `idle`
- `bootstrapping`
- `ready`
- `degrading`
- `shutting_down`
- `stopped`
- `failed`

Readiness and availability are tracked separately from the state machine, so an application can become unavailable before it fully stops.

Common flow:

1. `idle`
2. `bootstrapping`
3. `ready`
4. `degrading`
5. `shutting_down`
6. `stopped`

If startup fails after some subsystems already started, the runtime moves through `failed` and then cleans up what was already started.

### Programmatic Subsystems

Startup and teardown belong to the same subsystem definition:

```ts
import { createBootstrap } from "@trebired/startup";

const runtime = createBootstrap({
  subsystems: [
    {
      id: "metrics",
      async bootstrap(context) {
        const interval = setInterval(flushMetrics, 5_000);
        context.own(
          {
            stop() {
              clearInterval(interval);
            },
          },
          { name: "metrics-interval" },
        );
      },
      async shutdown() {
        await flushMetrics();
      },
    },
  ],
});
```

Subsystem fields:

- `id`: required stable identifier
- `dependsOn`: optional dependency list used for ordered startup and reverse-order shutdown
- `bootstrap(context)`: startup hook
- `degrade(context)`: optional pre-shutdown degradation hook
- `shutdown(context)`: optional teardown hook
- `order`: optional numeric tie-breaker when no dependency relationship exists

### Graceful Degradation

Applications often need to stop accepting new work before they fully shut down.

`degrade()` is the explicit transition for that:

```ts
await runtime.degrade({ reason: "rolling-update" });
```

That lets your app:

- fail readiness checks
- mark itself unavailable
- reject new work
- drain in-flight work in your own subsystem hooks

The library stays generic: it tracks readiness and availability, emits lifecycle events, and leaves health endpoints, request rejection, and drain semantics to your application code.

Inside subsystem hooks you can control readiness directly:

```ts
{
  id: "http",
  async degrade(context) {
    context.readiness.disable("draining");
    context.availability.disable("draining");
    await stopAcceptingNewRequests();
    await drainInflightRequests();
  },
}
```

### Shutdown Timeouts And Forced Teardown

Set a default timeout for the runtime:

```ts
const runtime = createBootstrap({
  lifecycle: {
    shutdownTimeoutMs: 15_000,
  },
  subsystems: [...],
});
```

Or override it for a single shutdown call:

```ts
await runtime.shutdown({
  reason: "sigterm",
  timeoutMs: 5_000,
});
```

If cleanup runs past the timeout:

- the report marks the step as `timed_out`
- if a force cleanup handler exists, the step is reported as `forced`
- a `shutdown:forced` lifecycle event is emitted

This makes it clear what stopped cleanly and what had to be forced.

### Structured Lifecycle Events

Subscribe to lifecycle events through `runtime.onEvent(...)` or `lifecycle.onEvent` in the constructor.

The runtime emits structured events for:

- bootstrap start, finish, and failure
- readiness enabled and disabled
- shutdown requested
- hook start, finish, and failure
- forced shutdown
- final stopped state

Bootstrap logs lifecycle events as package logs through the logger adapter.

### Shutdown Controller

Use `createBootstrapShutdownController()` when a host needs one place to request graceful shutdown, log the request, and optionally terminate after lifecycle attempts complete:

```ts
import { createBootstrapShutdownController } from "@trebired/startup";

const shutdown = createBootstrapShutdownController(runtime, {
  logger,
  timeoutMs: 8_000,
  defaultExitCode: 0,
  terminate(exitCode) {
    process.exit(exitCode);
  },
});

await shutdown.request({
  reason: "signal:SIGTERM",
  exitCode: 0,
});
```

Shutdown requests are idempotent. Repeated calls while a request is in flight return the same work, and later calls safely return the completed result. The controller calls `runtime.degrade({ reason })` and then `runtime.shutdown({ reason, timeoutMs })`, logs degrade and shutdown failures separately when a logger is provided, and never imports or depends on Node process globals.

Bind signals through injected registration:

```ts
const unbindSignals = shutdown.bindSignals({
  signals: ["SIGINT", "SIGTERM", "SIGHUP"],
  once: (signal, handler) => process.once(signal, handler),
  reason: (signal) => `signal:${signal}`,
  exitCode: 0,
});

unbindSignals();
```

`bindBootstrapShutdownSignals()` is also exported when a caller wants the binding helper separate from the controller instance.

### Directory Scan Mode

`bootstrap()`:

- scans first-level child directories under `dir`
- walks them recursively
- loads only `.js`, `.mjs`, `.ts`, and `.mts`
- runs only ordered files like `.1`, `.2`, and the final suffix such as `.a`
- injects non-option top-level keys by parameter name

Example:

```ts
await bootstrap({
  dir: "/srv/app/src/backend",
  config,
  db,
  log,
  logger: log,
  scan: {
    dirs: {
      include: ["db", "http", "jobs"],
      exclude: ["legacy", "db/fixtures"],
    },
    files: {
      excludeSuffixes: ["spec", "test", "d"],
      lastSuffix: "a",
    },
  },
});
```

Reserved option keys are:

- `dir`
- `scan`
- `verbose`
- `logger`
- `loggerAdapter`
- `lifecycle`
- `subsystems`

Everything else remains injectable as a dependency.

Scan rules set in the config apply to every scan:

```ts
export default defineConfig({
  forVersion: "0.10.0",
  bootstrap: {
    scan: { files: { excludeSuffixes: ["x"] } },
  },
  lifecycle: {
    allowRestart: false,
    shutdownTimeoutMs: 8000,
  },
});
```

### Lifecycle-Aware Scanned Modules

Scanned modules can stay in the old attach-function form, or they can use the newer subsystem model.

Example scanned subsystem module:

```ts
export default {
  id: "http",
  dependsOn: ["db"],
  async bootstrap(context) {
    const server = context.deps.http.createServer(context.deps.app);
    await new Promise((resolve) => server.listen(3000, resolve));
    context.own(server, { name: "http-server" });
  },
  async degrade(context) {
    context.readiness.disable("draining");
    context.availability.disable("draining");
  },
  async shutdown() {
    await flushPendingLogs();
  },
};
```

or:

```ts
export const subsystem = {
  id: "jobs",
  async bootstrap(context) {
    const consumer = startQueueConsumer();
    context.own(consumer, { name: "queue-consumer" });
  },
  async shutdown() {
    await drainQueue();
  },
};
```

These scanned subsystem modules work with `createBootstrap({ dir, ...deps })`.

### Owned Resources And Disposables

Bootstrap contexts make cleanup registration explicit and local to the subsystem that created the resource.

Use `context.own(...)` for a disposable object:

```ts
{
  id: "worker",
  async bootstrap(context) {
    const worker = startBackgroundWorker();
    context.own(worker, { name: "jobs-worker" });
  },
}
```

Recognized cleanup methods include:

- `dispose()`
- `close()`
- `stop()`
- `terminate()`
- `disconnect()`
- `destroy()`
- `abort()`
- `kill()`

Cleanup methods may be synchronous, promise-returning, or Node-style callback methods:

```ts
context.own(server, { name: "server" });
```

For a resource like `server.close(callback)`, shutdown waits until the callback fires. If the callback receives an error, the cleanup step is reported as failed.

Use `context.addCleanup(...)` for plain functions:

```ts
{
  id: "watcher",
  async bootstrap(context) {
    const stopWatching = startFileWatcher();
    context.addCleanup(stopWatching, { name: "file-watcher" });
  },
}
```

You can also override both graceful and forced cleanup behavior:

```ts
context.own(server, {
  name: "http-server",
  cleanup: async (value) => {
    await closeServerGracefully(value as Server);
  },
  forceCleanup: async (value) => {
    await destroyServerHard(value as Server);
  },
});
```

Owned resources are cleaned up after the subsystem's `shutdown()` hook, in reverse registration order.

### Bootstrap Logs

Bootstrap logs through the same logger adapter as the rest of the package, under `trebired.startup.bootstrap` (`.lifecycle`, `.runtime`, `.shutdown`). `lifecycle.onEvent` and `runtime.onEvent(...)` are for app-specific observers.

### Runtime API

```ts
import { createBootstrap } from "@trebired/startup";

const runtime = createBootstrap(options);
```

Runtime methods:

- `runtime.registerSubsystem(subsystem)`
- `runtime.bootstrap()`
- `runtime.degrade({ reason? })`
- `runtime.shutdown({ reason?, timeoutMs? })`
- `runtime.getState()`
- `runtime.getSnapshot()`
- `runtime.isReady()`
- `runtime.isAvailable()`
- `runtime.onEvent(listener)`

`bootstrap()` on the runtime returns a structured report:

```ts
type BootstrapRunReport = {
  state: "ready" | "degrading";
  readiness: boolean;
  availability: boolean;
  summary: {
    scanned: number;
    loaded: number;
    skipped: number;
    failed: number;
  };
  startedSubsystems: string[];
  failedSubsystems: string[];
};
```

`shutdown()` returns a structured teardown report:

```ts
type BootstrapShutdownReport = {
  state: "stopped";
  timeoutMs: number | null;
  reason?: string;
  steps: Array<{
    target: "subsystem" | "resource";
    phase: "degrade" | "shutdown" | "cleanup";
    subsystemId: string;
    name: string;
    status: "completed" | "failed" | "timed_out" | "forced";
    durationMs: number;
    error?: unknown;
  }>;
  completed: string[];
  failed: string[];
  timedOut: string[];
  forced: string[];
};
```

Repeated shutdown calls are safe and idempotent. If shutdown is already in progress, callers get the same in-flight result.

## Public API

Entrypoints:

- `@trebired/startup`
- `@trebired/startup/config`

The root entrypoint exports runtime creation, requirement checks, startup events, response guarding, template rendering, port helpers, timing helpers, the bootstrap runner (`createBootstrap()`, `bootstrap()`, `createBootstrapShutdownController()`, `bindBootstrapShutdownSignals()` and the suffix helpers), and their types. The config entrypoint exports `defineConfig()`, loading, normalization, and config types.

## What It Does Not Do

This package does not:

- Own product factory reset, updates, security reconciliation, or entity repair.
- Create application servers by itself.
- Assume HTTP, a queue, workers, or that it owns process exit.
- Build an application-specific subsystem graph.
- Terminate the process without caller-provided termination behavior.
