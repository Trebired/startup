import {
  createBootstrap,
  createBootstrapShutdownController,
} from "./bootstrap/index.js";
import { noop, ok, unavailable } from "@package/result";

import { STARTUP_LOG_GROUP } from "#constants";
import { applyStartupPresets, loadConfig, normalizeConfig } from "#config";
import { resolveLogger } from "#logging";
import { emitStartupEvent, startupEventCount } from "./events.js";
import { resolveBindHost, resolvePrimaryOrigins, resolvePrimaryPort } from "#ports";
import { checkRequirements } from "#requirements";
import { settleRequiredValues } from "./requirement/settle.js";
import { formatStartupDuration } from "#time";
import { PACKAGE_VERSION } from "#metadata";
import { openBootResponder, releaseBootResponder } from "./responses.js";
import type {
  BootstrapOptions,
  BootstrapRunReport,
} from "./bootstrap/index.js";
import type { NormalizedConfig, Config } from "#config-types";
import type {
  StartupContext,
  StartupEarlyBootAction,
  StartupEarlyBootDecision,
  StartupRunResult,
  StartupRuntimeHandle,
  StartupRuntimeOptions,
  StartupRequirementData,
} from "#types";

async function createStartupRuntime(
  options: StartupRuntimeOptions = {},
): Promise<StartupRuntimeHandle> {
  const config = await resolveStartupConfig(options);
  const logger = resolveLogger(options.logger, options.loggerAdapter);
  const context = createContext(options, config, logger);
  const bootstrapOptions = resolveBootstrapOptions(options, context);
  const runtime = createBootstrap(bootstrapOptions);
  const emit = (event: string, data = {}) => emitStartupEvent(context, event, { ...options.templateData, ...data });
  wrapBootstrapWithEvents(runtime, options, context, emit);
  const shutdownController = createBootstrapShutdownController(runtime, {
      ...options.shutdown,
      logger: options.logger,
      loggerAdapter: options.loggerAdapter,
      terminate: options.terminate,
      timeoutMs: config.lifecycle.shutdownTimeoutMs,
  });
  wrapShutdownWithEvent(shutdownController, emit);
  const cleanupSignals = bindShutdownSignals(shutdownController, options, config);
  return { config, cleanupSignals, emit, logger, runtime, shutdownController };
}

function wrapBootstrapWithEvents(
  runtime: StartupRuntimeHandle["runtime"],
  options: StartupRuntimeOptions,
  context: StartupContext,
  emit: StartupRuntimeHandle["emit"],
): void {
  const bootstrap = runtime.bootstrap.bind(runtime);
  runtime.bootstrap = async function bootstrapWithEvents() {
    const port = resolvePrimaryPort(context.config, context.env);
    emit("starting", { ...resolvePrimaryOrigins(context.config, context.env), port: port ?? undefined });
    const readyBefore = startupEventCount("ready");
    const responder = options.respondDuringBoot && port
    ? await openBootResponder({ host: resolveBindHost(context.config, context.env), logger: context.logger, port })
    : null;
    try {
      const report = await bootstrap();
      if (startupEventCount("ready") === readyBefore) emit("ready", readyData(context, report));
      return report;
    } catch (error) {
      emit("failed", { error: error instanceof Error ? error.message : String(error) });
      throw error;
    } finally {
      await releaseBootResponder(responder);
    }
  };
}

function wrapShutdownWithEvent(
  controller: StartupRuntimeHandle["shutdownController"],
  emit: StartupRuntimeHandle["emit"],
): void {
  const request = controller.request.bind(controller);
  controller.request = function requestWithEvent(input?: any) {
    emit("stopping", { reason: input && input.reason ? String(input.reason) : undefined });
    return request(input);
  } as typeof controller.request;
}

function readyData(context: StartupContext, bootstrap: BootstrapRunReport) {
  const startupMs = Date.now() - context.startedAt;
  return {
    ...resolvePrimaryOrigins(context.config, context.env),
    bootstrap,
    duration: formatStartupDuration(startupMs),
    packageVersion: PACKAGE_VERSION,
    port: resolvePrimaryPort(context.config, context.env) ?? undefined,
    startupMs,
  };
}

async function runStartup(options: StartupRuntimeOptions = {}): Promise<StartupRunResult> {
  const handle = await createStartupRuntime(options);
  const context = createContext(options, handle.config, handle.logger);
  const earlyBoot = await runEarlyBoot(options.earlyBoot, context);
  if (earlyBoot?.handled) return await finishEarlyBoot(options, earlyBoot);
  const settled = settleRequiredValues(handle.config, { cwd: context.projectRoot, env: context.env, logger: handle.logger });
  const requirements = await checkRequirements(handle.config, {
      checks: options.checks,
      cwd: context.projectRoot,
      env: { ...context.env, ...settled },
      isPortUsed: options.isPortUsed,
      logger: handle.logger,
      postgresConnector: options.postgresConnector,
      process: options.process,
  });
  if (!requirements.ok) return await finishRequirementFailure(options, requirements.data);
  const bootstrap = await runBootstrap(handle, context);
  return ok("startup-complete", { data: { bootstrap, requirements: requirements.data } });
}

async function resolveStartupConfig(
  options: StartupRuntimeOptions,
): Promise<NormalizedConfig> {
  if (options.config) {
    const applied = await applyStartupPresets(options.config as Config, options.projectRoot || process.cwd());
    return normalizeConfig(applied.config, {
        requireForVersion: true,
    });
  }
  return (await loadConfig(options.projectRoot || process.cwd())).config;
}

function createContext(
  options: StartupRuntimeOptions,
  config: NormalizedConfig,
  logger: StartupRuntimeHandle["logger"],
): StartupContext {
  return {
    config,
    env: options.env || process.env,
    logger,
    projectRoot: options.projectRoot || process.cwd(),
    startedAt: options.startedAt || Date.now(),
  };
}

function resolveBootstrapOptions(
  options: StartupRuntimeOptions,
  context: StartupContext,
): BootstrapOptions {
  const provided = typeof options.bootstrap === "function"
  ? options.bootstrap(context)
  : options.bootstrap || {};
  return {
    ...context.config.bootstrap,
    ...provided,
    lifecycle: {
      ...provided.lifecycle,
      shutdownTimeoutMs: context.config.lifecycle.shutdownTimeoutMs,
    },
    logger: options.logger,
    loggerAdapter: options.loggerAdapter,
  };
}

function bindShutdownSignals(
  controller: StartupRuntimeHandle["shutdownController"],
  options: StartupRuntimeOptions,
  config: NormalizedConfig,
): (() => void) | null {
  if (options.bindSignals === false) return null;
  return controller.bindSignals({
      once: options.onceProcessEvent || onceProcessEvent,
      reason: (signal) => `signal:${signal}`,
      signals: config.lifecycle.shutdownSignals,
  });
}

function onceProcessEvent(signal: string, handler: () => void): () => void {
  process.once(signal, handler);
  return () => process.off(signal, handler);
}

async function runEarlyBoot(
  earlyBoot: StartupRuntimeOptions["earlyBoot"],
  context: StartupContext,
): Promise<StartupEarlyBootDecision|null> {
  const actions = Array.isArray(earlyBoot) ? earlyBoot : earlyBoot ? [earlyBoot] : [];
  for (const action of actions) {
    const decision = await runEarlyBootAction(action, context);
    if (decision?.handled) return decision;
  }
  return null;
}

async function runEarlyBootAction(
  action: StartupEarlyBootAction,
  context: StartupContext,
): Promise<StartupEarlyBootDecision|null> {
  const decision = await action(context);
  if (!decision) return null;
  return decision.handled ? decision : null;
}

async function finishEarlyBoot(
  options: StartupRuntimeOptions,
  decision: StartupEarlyBootDecision,
): Promise<StartupRunResult> {
  if (typeof decision.exitCode === "number" && options.terminate) {
    await options.terminate(decision.exitCode);
  }
  return noop("startup-early-boot-handled", { data: { earlyBoot: decision } });
}

async function finishRequirementFailure(
  options: StartupRuntimeOptions,
  data: StartupRequirementData | null,
): Promise<StartupRunResult> {
  if (options.terminateOnFailure !== false && options.terminate) await options.terminate(1);
  return unavailable("startup-requirements-failed", {
      data: { requirements: data },
      message: false,
  });
}

async function runBootstrap(
  handle: StartupRuntimeHandle,
  context: StartupContext,
): Promise<BootstrapRunReport> {
  const started = Date.now();
  context.logger.info(`${STARTUP_LOG_GROUP}.runtime`, "bootstrap:start");
  const report = await handle.runtime.bootstrap();
  context.logger.info(`${STARTUP_LOG_GROUP}.runtime`, "bootstrap:finish", {
      took_ms: Date.now() - started,
  });
  return report;
}

export {
  createStartupRuntime,
  runStartup,
};
