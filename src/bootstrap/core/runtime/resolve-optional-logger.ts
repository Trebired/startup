import { resolveLogger } from "#d4qiqitddztf";
import type {
  BootstrapLogger,
  BootstrapLoggerAdapter,
  NormalizedBootstrapLogger,
} from "#5hdzr0ffb90p";

type OptionalBootstrapLoggerOptions = {
  logger?: BootstrapLogger;
  loggerAdapter?: BootstrapLoggerAdapter;
};

function resolveOptionalBootstrapLogger(
  options: OptionalBootstrapLoggerOptions,
): NormalizedBootstrapLogger | undefined {
  return options.logger || options.loggerAdapter
  ? resolveLogger(options.logger, options.loggerAdapter)
  : undefined;
}

export { resolveOptionalBootstrapLogger };
export type { OptionalBootstrapLoggerOptions };
