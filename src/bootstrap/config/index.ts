import { loadCachedConfigSync as loadStartupConfigSync } from "./../../config/load.js";
import { mergeConfigOptions, normalizeConfig } from "./normalize.js";
import type { NormalizedBootstrapConfig } from "./types.js";

function loadCachedConfigSync(): NormalizedBootstrapConfig {
  const config = loadStartupConfigSync(undefined, { ignorePresets: true });
  return normalizeConfig({
      ...config.bootstrap,
      lifecycle: {
        allowRestart: config.lifecycle.allowRestart,
        shutdownTimeoutMs: config.lifecycle.shutdownTimeoutMs,
      },
  });
}

export { loadCachedConfigSync, mergeConfigOptions, normalizeConfig };
export type {
  BootstrapConfig,
  BootstrapConfigurableOptions,
  NormalizedBootstrapConfig,
} from "./types.js";
