import { VERBOSE_ENV_KEYS } from "#0oq48aj6zsdv";

export function isTruthyEnvValue(value: unknown): boolean {
  return ["1", "true", "on", "yes"].includes(String(value || "").trim().toLowerCase());
}

export function envVerbose(env: Record<string, unknown> = process.env): boolean {
  for (const key of VERBOSE_ENV_KEYS) {
    if (isTruthyEnvValue(env[key])) return true;
  }

  return false;
}
