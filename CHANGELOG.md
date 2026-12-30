# Changelog

## Unreleased

- 0.10.1 is the first published 0.10 release. 0.10.0 was tagged, but its publish failed because `bun.lock` still listed `@trebired/bootstrap`. The lockfile no longer does, and the README examples target 0.10.0. A config written for 0.9 needs `forVersion: "0.10.0"`.

## 0.10.0
- `@trebired/bootstrap` is now part of startup, and startup no longer depends on it. `createBootstrap()`, `bootstrap()`, `createBootstrapShutdownController()`, `bindBootstrapShutdownSignals()`, the suffix helpers (`suffixOfName`, `isAttachFile`, `compareFiles` and the rest) and every `Bootstrap*` type are exported from `@trebired/startup`. Change `from "@trebired/bootstrap"` to `from "@trebired/startup"` and drop the dependency.
- There is one config file. Bootstrap no longer reads `.trebired/bootstrap/config.ts`; it reads the `bootstrap` section (`dir`, `scan`, `verbose`) and the `lifecycle` section of `.trebired/startup/config.ts`, so `createBootstrap()` and `bootstrap()` called on their own follow it too. Move a bootstrap config's `scan` into `bootstrap.scan` and delete the file. `lifecycle` takes `allowRestart`. Bootstrap reads the project file's own keys without its presets; `runStartup()` passes the sections from the full config. `loadConfigSync()` and `loadCachedConfigSync()` take `ignorePresets: true` for that read, where they refused a config with presets before. The bootstrap config API (`@trebired/bootstrap/config`, its `defineConfig()`, `loadConfig()` and `BOOTSTRAP_PROJECT_CONFIG_PATH`) is gone.
- Bootstrap's logs are under `trebired.startup.bootstrap`: `trebired.bootstrap.lifecycle` is now `trebired.startup.bootstrap.lifecycle`, and the same for `.runtime` and `.shutdown`. Their source is `@trebired/startup`.
- The pack check packs into its temporary folder and reads both shapes of `npm pack --json`. With npm 12 it failed, and it wrote the tarball beside the package, over a released one of the same version.
- A value requirement takes `format: { prefix, characters, length }`, a value in a set format such as `I_` followed by 8 of `A-Z0-9`. `characters` lists characters and ranges. A value in another format fails with `startup-value-format-mismatch` and a message that names the format.
- With `generate: true`, startup makes the value itself: `settleRequiredValues(config, { env, logger })` writes a new one in the format to the configured env file and the process env when the value is missing or in another format, logs the key with the old and new value, and returns the values it wrote. `runStartup()` settles before it checks requirements. The package now depends on `@trebired/env`.

## 0.9.0

- Added `presets.use` to the startup config, resolved by `applyPresets` from `@trebired/utils` like the `@trebired/frontend` and Code Discipline presets. `loadConfig()` and the runtime apply them, and `applyStartupPresets()` applies them to a config object. `loadConfigSync()` refuses a config that declares presets.
- The config's `messages` map is split in two. `logs` holds lines written to the logger and `responses` holds plain text sent to clients. Startup carries no text and no message names of its own: the app names every entry, and each fires on its required `on` event. A config that still declares `messages` fails with an error saying so. The Trebired texts moved to `@trebired/configs/startup/preset_01` (0.13.0). Removed the per-message `preset` field and its `prose`, `minimal`, `raw`, `multi`, `timed` and `banner` texts, along with `MESSAGE_PRESETS`, `messagePresetNames()` and `resolveMessagePreset()`.
- Added startup events. The runtime emits `starting`, `ready` (unless the app emitted it during bootstrap), `failed` and `stopping`, and the app emits its own with `handle.emit()` or `emitStartupEvent()`. Event data fills the template placeholders. `emitStartupMessage()` is removed, and `messageData` on the runtime options is renamed `templateData`.
- Added responses. A response is active from its `on` event until one of its `until` events, with its own `status` (503 by default) and `retryAfter`. While one is active, the server given to `listenStrict()` answers every request with its text and refuses every WebSocket upgrade. `guardStartupServer()` guards a server that listens on its own, and `activeStartupResponse()` reads the active one.
- Added `createStartupRuntime({ respondDuringBoot: true })`. While bootstrap runs, the primary port answers with the active response, where it refused the connection before. `listenStrict()` closes it before the application server listens on that port, and the runtime closes it when bootstrap ends. Added `releaseBootResponder()`, `renderStartupTemplate()` and `resolveBindHost()`.

## 0.8.2

- `startupMark` logs through the package's own adapter logger instead of calling the logger it is given directly. Its `trebired.startup.runtime` line now passes the log namespace guard when an application hands it a forwarding logger, one that looks the real logger up at call time.
- Raised the `@trebired/logger-adapter` range to `^0.8.5`, the release whose checked claims keep their owner through such a logger.

## 0.8.1

- Raised the dependency ranges to the current releases: `@trebired/bootstrap` to `^2.3.4`, `@trebired/logger-adapter` to `^0.8.2`, `@trebired/result` to `^1.4.1`, `@trebired/utils` to `^0.9.7`.
- Moved the repository's own Code Discipline config to `@trebired/code-discipline` 8 and the named preset `@trebired/configs/code-discipline/preset_01` from `@trebired/configs` 0.6.0.

## 0.8.0

- Added multi-port startup messages. `messageData` now accepts `ports`, `origins` and `loopbackOrigins` alongside the existing singular fields, and the `{ports}`, `{origins}` and `{loopbackOrigins}` placeholders render them as a comma separated list.
- `{port}`, `{origin}` and `{loopbackOrigin}` fall back to the plural value when only the plural is supplied, so an app that serves several ports no longer reports just one of them as if it were the only one.
- Added the `ready.multi` message preset: `Server ready :: {origins} ({duration})`.
- The runtime metadata on the ready message now carries `ports`, `origins` and `loopback_origins`.

## 0.7.3

- Moved to `@trebired/logger-adapter` 0.6.0, which depends on `@trebired/logger` 3.0.0.
- Updated the shipped `.trebired/logger/config.ts` `forVersion` to `3.0.0`. The logger checks `forVersion` by major and minor version, so under `@trebired/logger` 3.0 the old `2.7.0` value failed the check and this package's log prefix was dropped.

## 0.7.2

- Changed the verification scripts and examples to print through `@trebired/logger-adapter` instead of `console` and `process.stdout`.

## 0.7.1

- Changed the `requirements:failed` log line to name what failed. It now reads `requirements:failed :: port: Port is already in use (3999); env: Missing required env DATABASE_URL (DATABASE_URL)` instead of the bare status. The individual failures were only ever in the log metadata, so an application configuring `console: { metadata: false }` saw a failure with no reason at all. Up to four failures are summarized, then a count of the rest.
- Changed the `forVersion` check to pass the config object to `resolveForVersion()`, so a config that does not declare `forVersion` as its first key fails instead of loading.
- Updated the shipped `.trebired/logger/config.ts` `forVersion` to `2.7.0` and the `@trebired/utils` dependency range to `^0.9.3`. Ranges permitting 0.9.0 through 0.9.2 must be avoided: those releases throw when a caller validates a version without passing the config object.

## 0.6.2

### Fixed

- Requirement failures that wrap a caught exception now carry the reason. `failure()` appends the
  underlying message (and its `code`, when present) to the failure `message` and records it as a new
  `reason` field, so `requirements:failed` reports `Path requirement failed: ENOENT: no such file or
  directory, stat '/srv/data' (ENOENT)` instead of the bare `Path requirement failed`. This affects
  every check that attaches a caught error: `path`, `url`, `port`, and `postgres`. The raw `error` is
  still attached unchanged for callers that want the stack. Logging the reason legibly also needs
  `@trebired/logger` 2.6.3 or newer, which stops `JSON.stringify` flattening `Error` instances to `{}`.

## 0.6.1

### Changed

- Moved the `@trebired/utils` dependency range from `^0.6.0` to `^0.8.0`, matching the rest of
  the `@trebired` packages. For 0.x versions those two ranges are disjoint (`>=0.6.0 <0.7.0` vs
  `>=0.8.0 <0.9.0`), so any project combining this package with one already on `^0.8.0`
  (`@trebired/frontend`, `@trebired/uploads`, `@trebired/env`, `@trebired/security`) resolved two
  copies of `@trebired/utils` — a hoisted 0.6.x alongside a nested 0.8.x — duplicating code and
  letting app-level imports of `@trebired/utils` silently resolve to a different copy than this
  package used internally. Nothing this package uses changed across those releases; the only
  breaking change in 0.8.0 was the env module moving to `@trebired/env`, which this package does
  not import.

## 0.6.0

### Added

- Startup messages can select a named preset instead of restating a template. `messages.<key>.preset` picks from a registry grouped by message key, so a `ready` style cannot be chosen for `welcome`. `welcome` offers `prose`, `minimal`, and `banner`; `ready` offers `prose`, `raw`, `timed`, and `minimal`. Resolution is explicit `text` first, then the named preset, then the key's default preset; `level` follows the same order, so a preset carries its own level unless one is configured. An unknown preset name throws during `normalizeConfig()` rather than falling back, so a typo cannot silently emit different output than the config asked for.
- `origin` and `loopbackOrigin` are derived from the primary port requirement. Both were already declared on `StartupMessageData` but were only ever populated when a caller passed them, so an origin-based message rendered as `Server ready :: `. `resolvePrimaryOrigins()` builds them from the requirement's `host`/`hostEnv` and resolved port, treating a wildcard bind (`0.0.0.0`, `::`) as loopback since that is where the server is actually reachable. A caller-supplied value still wins.
- `MESSAGE_PRESETS`, `messagePresetNames()`, and `resolveMessagePreset()` are exported for tooling.

### Fixed

- A message line whose placeholders cannot be resolved is now skipped instead of logged half-rendered. `renderTemplate()` substitutes an empty string for anything missing, which turned `Server ready :: {origin}` into `Server ready :: ` when no port was resolvable. Other lines of the same message still emit.

The shipped `welcome` and `ready` text is unchanged — it is now the `prose` preset and remains the default, so an app that configures no preset logs exactly what it logged before.

## 0.5.5

- Updated bootstrap and result dependency ranges to the current package releases so consumers do not retain older nested logger-adapter installs.

## 0.5.4

- Updated bootstrap and logger-adapter dependencies so startup-owned bootstrap initialization logs use the idempotent package initialization path.

## 0.5.3

- Removed dead `config.creator` from `package.json`.
- Updated shared utilities to `@trebired/utils@^0.6.0` and replaced the removed `readPackageIdentity()` with `readPackageJsonUrl()` + `readOrganizationIdentity()` + `packageSlug()`/`joinLogGroup()`. No change to exported metadata values.

## 0.5.2

- Made startup task, service, step, lifecycle, and timing logs package-owned and generic.
- Kept caller-specific labels in metadata instead of allowing custom groups or messages.
- Stopped logging successful scheduled task runs; only failures are logged.

## 0.5.0

- Added generic process requirements so apps can declare root, uid, and gid preflight checks in startup config.

## 0.4.1

- Trimmed public config type exports so requirement internals stay internal to the package.

## 0.4.0

- Added generic startup helpers for boot token parsing, lifecycle failure handling, startup state flags, strict listen handling, task cleanup management, startup step orchestration, and discovered-file bootstrapping.

## 0.3.1

- Normalized loggers inside direct requirement checks so apps can pass the standard Trebired logger shape.

## 0.3.0

- Renamed public config types to package-local names such as `Config`, `NormalizedConfig`, and `PathRequirementConfig`.

## 0.2.0

- Added generic value validators, path templates, URL required part checks, and port host env support for startup requirements.
- Moved startup requirement, message, and runtime logs under explicit package-owned log groups.
- Updated direct package dependencies to current Trebired versions.

## 0.1.3

- Updated shared utilities to `@trebired/utils@^0.4.4`.

All notable package changes are documented here.

## 0.1.2

- Updated shared utilities to `@trebired/utils@^0.4.3`.
- Replaced local value/version helpers and package metadata parsing with shared utilities.

## 0.1.1

- Fixed shutdown logging so Bootstrap-owned shutdown events keep the Bootstrap log group instead of being nested under Startup.

## 0.1.0

- Added the first generic startup shell with config loading, requirements checks, lifecycle glue, shutdown binding, timing helpers, and configurable startup messages.
