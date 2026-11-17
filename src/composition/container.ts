import type { AppConfig, DataSource } from "./config"

/**
 * The composition root: one line per module, each built by its
 * `create<Module>Services(config, overrides)`. No DI container: a single
 * window has no request scope, so one would add indirection without value.
 */
export interface Container {
  /** Where the screens' data comes from, so the shell can say it is fictional. */
  readonly dataSource: DataSource
}

export function createContainer(config: AppConfig): Container {
  return {
    dataSource: config.dataSource,
  }
}
