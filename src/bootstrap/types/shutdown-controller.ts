import type {
  BootstrapDegradeReport,
  BootstrapShutdownOptions,
  BootstrapShutdownReport,
} from "#5hdzr0ffb90p";

type BootstrapShutdownControllerOptions = {
  defaultExitCode?: number;
  logger?: import("#5hdzr0ffb90p").BootstrapLogger;
  loggerAdapter?: import("#5hdzr0ffb90p").BootstrapLoggerAdapter;
  terminate?: (exitCode: number) => unknown | Promise<unknown>;
  timeoutMs?: number;
};

type BootstrapShutdownControllerRequestOptions = BootstrapShutdownOptions& {
  exitCode?: number;
};

type BootstrapShutdownControllerResult = {
  degradeError?: unknown;
  degraded?: BootstrapDegradeReport;
  exitCode: number;
  reason?: string;
  shutdown?: BootstrapShutdownReport;
  shutdownError?: unknown;
  terminated: boolean;
};

type BootstrapSignalRegistrationCleanup =
|void
|(() => unknown)
| {
  dispose?: () => unknown;
  off?: () => unknown;
  remove?: () => unknown;
  unsubscribe?: () => unknown;
};

type BootstrapShutdownSignalBindingOptions = {
  exitCode?: number;
  once: (signal: string, handler: () => void) => BootstrapSignalRegistrationCleanup;
  reason?: (signal: string) => string;
  signals?: readonly string[];
};

type BootstrapShutdownController = {
  bindSignals: (options: BootstrapShutdownSignalBindingOptions) => () => void;
  request: (options?: BootstrapShutdownControllerRequestOptions) => Promise<BootstrapShutdownControllerResult>;
};

export type {
  BootstrapShutdownController,
  BootstrapShutdownControllerOptions,
  BootstrapShutdownControllerRequestOptions,
  BootstrapShutdownControllerResult,
  BootstrapShutdownSignalBindingOptions,
  BootstrapSignalRegistrationCleanup,
};
