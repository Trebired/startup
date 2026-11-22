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

`@trebired/startup` sits above `@trebired/bootstrap`. Bootstrap owns dependency-ordered lifecycle execution. Startup owns reusable boot glue around requirements, timing, events, logs, responses, and shutdown.

### Requirements

Requirements are structured checks for environment values, paths, URLs, PostgreSQL connections, ports, and process identity. Checks return structured results and do not terminate directly.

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
  forVersion: "0.9.0",
  presets: {
    use: ["@trebired/configs/startup/preset_01"],
  },
  logs: {
    ready: { enabled: false, on: "ready" },
  },
});
```

`loadConfig()` and the runtime apply presets. `loadConfigSync()` refuses a config that declares them, and `applyStartupPresets()` applies them to a config object.

### Logs and Responses

Startup carries no text of its own and knows no message names. The config holds two separate maps, and the app names every entry:

- `logs` are lines written to the logger. Each takes `on`, `text` (one line or several), `level`, `metadata` and `enabled`.
- `responses` are plain text sent to clients in place of the application. Each takes `on`, `until`, `text`, `status` (503 by default), `retryAfter` in seconds (1 by default) and `enabled`.

```ts
export default defineConfig({
  forVersion: "0.9.0",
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

## Public API

Entrypoints:

- `@trebired/startup`
- `@trebired/startup/config`

The root entrypoint exports runtime creation, requirement checks, startup events, response guarding, template rendering, port helpers, timing helpers, and runtime types. The config entrypoint exports `defineConfig()`, loading, normalization, and config types.

## What It Does Not Do

This package does not:

- Own product factory reset, updates, security reconciliation, or entity repair.
- Create application servers by itself.
- Replace `@trebired/bootstrap`.
- Terminate the process without caller-provided termination behavior.
