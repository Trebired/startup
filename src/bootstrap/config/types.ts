import type {
  BootstrapLifecycleOptions,
  BootstrapOptions,
  BootstrapScanOptions,
} from "#5hdzr0ffb90p";

type BootstrapConfig = {
  dir?: string;
  lifecycle?: Omit<BootstrapLifecycleOptions, "onEvent">;
  scan?: BootstrapScanOptions;
  verbose?: boolean;
};

type NormalizedBootstrapConfig = {
  dir?: string;
  lifecycle?: Omit<BootstrapLifecycleOptions, "onEvent">;
  scan?: BootstrapScanOptions;
  verbose?: boolean;
};

type BootstrapConfigurableOptions = Pick<BootstrapOptions, "dir"|"lifecycle"|"scan"|"verbose">;

export type {
  BootstrapConfig,
  BootstrapConfigurableOptions,
  NormalizedBootstrapConfig,
};
