import { STARTUP_LOG_GROUP } from "#constants";
import { createTemplateData, renderLines, runtimeMetadata } from "#templates";
import { updateResponses } from "./responses.js";
import type { NormalizedConfig } from "#config-types";
import type { NormalizedStartupLogger, StartupTemplateData } from "#types";

type StartupEventContext = {
  config: NormalizedConfig;
  logger: NormalizedStartupLogger;
};

const emittedCounts = new Map<string, number>();

function emitStartupEvent(
  context: StartupEventContext,
  event: string,
  data: StartupTemplateData = {},
): void {
  const name = String(event || "").trim();
  if (!name) return;
  emittedCounts.set(name, startupEventCount(name) + 1);
  const templateData = createTemplateData(context.config, data);
  writeLogs(context, name, templateData);
  updateResponses(context.config, name, templateData, context.logger);
}

function writeLogs(context: StartupEventContext, event: string, data: StartupTemplateData): void {
  for (const [key, log] of Object.entries(context.config.logs || {})) {
    if (!log.enabled || log.on !== event) continue;
    const metadata = { ...log.metadata, ...runtimeMetadata(data), event, log: key };
    for (const line of renderLines(log.text, data)) {
      context.logger.log(log.level, `${STARTUP_LOG_GROUP}.logs`, line, metadata);
    }
  }
}

function startupEventCount(event: string): number {
  return emittedCounts.get(event) || 0;
}

function resetStartupEventsForTests(): void {
  emittedCounts.clear();
}

export { emitStartupEvent, resetStartupEventsForTests, startupEventCount };
export type { StartupEventContext };
