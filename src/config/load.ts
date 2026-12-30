import fs from "node:fs";
import fsPromises from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";

import { applyPresets } from "@trebired/utils";

import { STARTUP_PROJECT_CONFIG_PATH } from "#constants";
import { PACKAGE_VERSION } from "#metadata";
import type {
  LoadedConfig,
  LoadConfigOptions,
  Config,
} from "./types.js";
import { defineConfig, normalizeConfig } from "./normalize.js";

const EMPTY_CONFIG = Object.freeze(normalizeConfig(
    { forVersion: PACKAGE_VERSION },
    { requireForVersion: false },
));

let cachedConfigs = new Map<string, LoadedConfig>();

async function loadConfig(
  projectRoot = process.cwd(),
  options: LoadConfigOptions = {},
): Promise<LoadedConfig> {
  const root = path.resolve(projectRoot);
  const configPath = options.configPath
  ? path.resolve(root, options.configPath)
  : await findConfig(options.searchFrom || root, root);
  if (!configPath) return handleMissingConfig(options);
  if (!await pathExists(configPath)) throw new Error(`startup config was not found: ${configPath}`);
  const source = await fsPromises.readFile(configPath, "utf8");
  const applied = await applyStartupPresets(readSourceConfig(source, configPath), root);
  return loadedConfig(configPath, applied.config, applied.dependencies);
}

async function applyStartupPresets(
  config: Config,
  projectRoot = process.cwd(),
): Promise<{config:Config;dependencies:string[]}> {
  const dependencies: string[] = [];
  const applied = await applyPresets(config, {
      importModule: async(file) => {
        dependencies.push(file);
        return readSourceConfig(await fsPromises.readFile(file, "utf8"), file);
      },
      label: "startup",
      packageName: "startup",
      packageVersion: PACKAGE_VERSION,
      projectRoot: path.resolve(projectRoot),
  });
  return { config: applied.config as Config, dependencies };
}

function loadConfigSync(
  projectRoot = process.cwd(),
  options: LoadConfigOptions = {},
): LoadedConfig {
  const root = path.resolve(projectRoot);
  const configPath = options.configPath
  ? path.resolve(root, options.configPath)
  : findConfigSync(options.searchFrom || root, root);
  if (!configPath) return handleMissingConfig(options);
  if (!fs.existsSync(configPath)) throw new Error(`startup config was not found: ${configPath}`);
  const source = fs.readFileSync(configPath, "utf8");
  const { presets, ...ownConfig } = readSourceConfig(source, configPath);
  if (options.ignorePresets === true) return loadedConfig(configPath, ownConfig);
  const config = { ...ownConfig, presets };
  if (presets !== undefined) {
    throw new Error(`startup config declares presets, which only loadConfig() applies: ${configPath}`);
  }
  return loadedConfig(configPath, config);
}

function loadCachedConfigSync(
  projectRoot = process.cwd(),
  options: Pick<LoadConfigOptions, "ignorePresets"> = {},
): LoadedConfig["config"] {
  const root = path.resolve(projectRoot);
  const configPath = findConfigSync(root);
  const ignorePresets = options.ignorePresets === true;
  const cacheKey = `${configPath || `missing:${root}`}${ignorePresets ? ":own" : ""}`;
  const cached = cachedConfigs.get(cacheKey);
  if (cached) return cached.config;
  const loaded = configPath ? loadConfigSync(root, { configPath, ignorePresets }) : missingConfig();
  cachedConfigs.set(cacheKey, loaded);
  return loaded.config;
}

function resetConfigCacheForTests(): void {
  cachedConfigs = new Map<string, LoadedConfig>();
}

async function findConfig(startDir = process.cwd(), boundaryDir?: string): Promise<string|null> {
  let current = path.resolve(startDir);
  const boundary = boundaryDir ? path.resolve(boundaryDir) : "";
  for (;; ) {
    const candidate = path.join(current, STARTUP_PROJECT_CONFIG_PATH);
    if (await pathExists(candidate)) return candidate;
    if (boundary && current === boundary) return null;
    const parent = path.dirname(current);
    if (parent === current) return null;
    current = parent;
  }
}

function findConfigSync(startDir = process.cwd(), boundaryDir?: string): string | null {
  let current = path.resolve(startDir);
  const boundary = boundaryDir ? path.resolve(boundaryDir) : "";
  for (;; ) {
    const candidate = path.join(current, STARTUP_PROJECT_CONFIG_PATH);
    if (fs.existsSync(candidate)) return candidate;
    if (boundary && current === boundary) return null;
    const parent = path.dirname(current);
    if (parent === current) return null;
    current = parent;
  }
}

async function pathExists(filePath: string): Promise<boolean> {
  try {
    await fsPromises.access(filePath);
    return true;
  } catch {
    return false;
  }
}

function handleMissingConfig(options: LoadConfigOptions): LoadedConfig {
  if (options.defaultIfMissing === false) throw new Error("startup config was not found");
  return missingConfig();
}

function missingConfig(): LoadedConfig {
  return { config: EMPTY_CONFIG, configPath: null, dependencies: [] };
}

function loadedConfig(configPath: string, config: Config, presetFiles: string[] = []): LoadedConfig {
  return {
    config: normalizeConfig(config, { configPath, requireForVersion: true }),
    configPath,
    dependencies: [configPath, ...presetFiles],
  };
}

function readSourceConfig(source: string, configPath: string): Config {
  const candidate = runConfigSource(source, configPath);
  if (!candidate || typeof candidate !== "object" || Array.isArray(candidate)) {
    throw new Error(`startup config must default-export an object: ${configPath}`);
  }
  return candidate as Config;
}

function runConfigSource(source: string, configPath: string): unknown {
  try {
    return Function(
      "defineConfig",
      `${toRuntimeConfigSource(source, configPath)}\n//# sourceURL=${pathToFileURL(configPath).href}`,
    )(defineConfig);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(`startup config failed to load: ${configPath}: ${reason}`);
  }
}

function toRuntimeConfigSource(source: string, configPath: string): string {
  const withoutImports = source
  .replace(/^\s*import\s+type\s+[\s\S]*?\s+from\s+["'][^"']+["'];?\s*$/gmu, "")
  .replace(/^\s*import\s+[\s\S]*?\s+from\s+["'][^"']+["'];?\s*$/gmu, "")
  .replace(/^\s*import\s+["'][^"']+["'];?\s*$/gmu, "");
  const runtimeSource = withoutImports.replace(/\bexport\s+default\b/u, "return");
  if (runtimeSource === withoutImports) {
    throw new Error(`startup config must default-export an object: ${configPath}`);
  }
  if (/\bexport\b/u.test(runtimeSource)) {
    throw new Error(`startup config only supports a default export: ${configPath}`);
  }
  return runtimeSource;
}

export {
  STARTUP_PROJECT_CONFIG_PATH,
  applyStartupPresets,
  findConfig,
  findConfigSync,
  loadCachedConfigSync,
  loadConfig,
  loadConfigSync,
  resetConfigCacheForTests,
};
