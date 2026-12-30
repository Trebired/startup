import type { BootstrapOptions } from "./../bootstrap/types.js";
import type { StartupLogLevel } from "#types";

type ProductConfig = {
  name?: string;
  version?: string;
};

type EnvRequirementsConfig = {
  required?: string[] | string;
};

type RequirementConditionConfig = {
  env?: string;
  equals?: string | string[];
  notEquals?: string | string[];
  exists?: boolean;
};

type ValueFormatConfig = {
  prefix?: string;
  characters: string;
  length: number;
};

type ValueRequirementConfig = {
  env?: string;
  value?: string | number | boolean;
  required?: boolean;
  allowed?: string[] | string;
  forbidden?: string[] | string;
  format?: ValueFormatConfig;
  generate?: boolean;
  pattern?: string;
  notPattern?: string;
  statusCode?: string;
  message?: string;
  when?: RequirementConditionConfig;
};

type PathRequirementConfig = {
  env?: string;
  path?: string;
  kind?: "dir" | "file";
  create?: boolean;
  writable?: boolean;
  when?: RequirementConditionConfig;
};

type UrlRequirementConfig = {
  env?: string;
  value?: string;
  protocols?: string[] | string;
  requiredParts?: string[] | string;
  when?: RequirementConditionConfig;
};

type PostgresRequirementConfig = {
  env?: string;
  value?: string;
  timeoutMs?: number;
  when?: RequirementConditionConfig;
};

type PortRequirementConfig = {
  env?: string;
  value?: number | string;
  defaultValue?: number | string;
  host?: string;
  hostEnv?: string;
  checkAvailable?: boolean;
  when?: RequirementConditionConfig;
};

type ProcessRequirementConfig = {
  root?: boolean;
  uid?: number | string;
  gid?: number | string;
  statusCode?: string;
  message?: string;
  when?: RequirementConditionConfig;
};

type RequirementsConfig = {
  env?: EnvRequirementsConfig;
  values?: ValueRequirementConfig[];
  paths?: PathRequirementConfig[];
  urls?: UrlRequirementConfig[];
  postgres?: PostgresRequirementConfig[];
  ports?: PortRequirementConfig[];
  process?: ProcessRequirementConfig;
};

type LifecycleConfig = {
  allowRestart?: boolean;
  shutdownSignals?: string[] | string;
  shutdownTimeoutMs?: number;
};

type LogConfig = {
  enabled?: boolean;
  level?: StartupLogLevel;
  metadata?: Record<string, unknown>;
  on?: string;
  text?: string | string[];
};

type LogsConfig = Record<string, LogConfig|undefined>;

type ResponseConfig = {
  enabled?: boolean;
  on?: string;
  retryAfter?: number;
  status?: number;
  text?: string | string[];
  until?: string | string[];
};

type ResponsesConfig = Record<string, ResponseConfig|undefined>;

type PresetsConfig = {
  use?: string | string[];
};

type Config = {
  forVersion?: string;
  presets?: PresetsConfig;
  product?: ProductConfig;
  requirements?: RequirementsConfig;
  lifecycle?: LifecycleConfig;
  logs?: LogsConfig;
  responses?: ResponsesConfig;
  bootstrap?: Pick<BootstrapOptions, "dir"|"scan"|"verbose">;
};

type NormalizedLogConfig = {
  enabled: boolean;
  level: StartupLogLevel;
  metadata: Record<string, unknown>;
  on: string;
  text: string[];
};

type NormalizedResponseConfig = {
  enabled: boolean;
  on: string;
  retryAfter: number;
  status: number;
  text: string[];
  until: string[];
};

type NormalizedConfig = {
  forVersion: string;
  product: Required<ProductConfig>;
  requirements: {
    env: {
      required: string[];
    };
    values: ValueRequirementConfig[];
    paths: PathRequirementConfig[];
    urls: Array<UrlRequirementConfig& {
      protocols: string[];
      requiredParts: string[];
    }>;
    postgres: Required<PostgresRequirementConfig>[];
    ports: PortRequirementConfig[];
    process: ProcessRequirementConfig;
  };
  lifecycle: {
    allowRestart?: boolean;
    shutdownSignals: string[];
    shutdownTimeoutMs: number;
  };
  logs: Record<string, NormalizedLogConfig>;
  responses: Record<string, NormalizedResponseConfig>;
  bootstrap: Pick<BootstrapOptions, "dir"|"scan"|"verbose">;
};

type LoadedConfig = {
  config: NormalizedConfig;
  configPath: string | null;
  dependencies: string[];
};

type LoadConfigOptions = {
  configPath?: string;
  defaultIfMissing?: boolean;
  ignorePresets?: boolean;
  searchFrom?: string;
};

export type {
  LoadedConfig,
  LoadConfigOptions,
  NormalizedConfig,
  NormalizedLogConfig,
  NormalizedResponseConfig,
  Config,
  EnvRequirementsConfig,
  LifecycleConfig,
  LogConfig,
  LogsConfig,
  PresetsConfig,
  PathRequirementConfig,
  PortRequirementConfig,
  PostgresRequirementConfig,
  ProcessRequirementConfig,
  ProductConfig,
  RequirementConditionConfig,
  RequirementsConfig,
  ResponseConfig,
  ResponsesConfig,
  UrlRequirementConfig,
  ValueFormatConfig,
  ValueRequirementConfig,
};
