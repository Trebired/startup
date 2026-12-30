import { readProcessEnv, writeConfiguredEnvFileValue, writeProcessEnvValue } from "@trebired/env";
import { toTrimmedString as toString } from "@trebired/utils";
import { normalizeConfig } from "#config-normalize";
import { STARTUP_LOG_GROUP } from "#constants";
import { resolveLogger } from "#logging";
import { generateFormattedValue, matchesFormat } from "./format.js";
import { matchesCondition } from "./helpers.js";
import type { Config, NormalizedConfig } from "#config-types";
import type { StartupEnv, StartupLogger, StartupLoggerAdapter, StartupRequirementContext } from "#types";

type SettleRequiredValuesContext = {
  cwd?: string;
  env?: StartupEnv;
  logger?: StartupLogger;
  loggerAdapter?: StartupLoggerAdapter;
};

function settleContext(config: NormalizedConfig | Config, context: SettleRequiredValuesContext): StartupRequirementContext {
  return {
    config: normalizeConfig(config, { requireForVersion: true }),
    cwd: context.cwd || process.cwd(),
    env: { ...(context.env || readProcessEnv()) },
    logger: resolveLogger(context.logger, context.loggerAdapter),
  };
}

function writeSettledValue(context: StartupRequirementContext, key: string, value: string): boolean {
  try {
    writeConfiguredEnvFileValue(key, value);
    writeProcessEnvValue(key, value);
    return true;
  } catch (error) {
    context.logger.fail(`${STARTUP_LOG_GROUP}.requirements`, `requirements:value-not-written :: ${key}`, {
        error: error instanceof Error ? error.message : String(error),
        key,
    });
    return false;
  }
}

function settleRequiredValues(config: NormalizedConfig | Config, context: SettleRequiredValuesContext = {}): Record<string, string> {
  const full = settleContext(config, context);
  const settled: Record<string, string> = {};
  for (const requirement of full.config.requirements.values) {
    const key = toString(requirement.env);
    if (!key || requirement.generate !== true || !requirement.format) continue;
    if (!matchesCondition(requirement.when, full)) continue;
    const current = toString(full.env[key]);
    if (current && matchesFormat(current, requirement.format)) continue;
    const next = generateFormattedValue(requirement.format);
    if (!writeSettledValue(full, key, next)) continue;
    full.env[key] = next;
    settled[key] = next;
    full.logger.log("info", `${STARTUP_LOG_GROUP}.requirements`, `requirements:value-generated :: ${key}`, {
        key,
        previous: current || null,
        value: next,
    });
  }
  return settled;
}

export { settleRequiredValues };
export type { SettleRequiredValuesContext };
