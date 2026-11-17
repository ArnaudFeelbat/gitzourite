/// <reference types="vite/client" />

// Every variable GitZourite reads, so a typo is a compile error. Only
// composition/config.ts reads them; each one ships in the bundle, so none may
// hold a secret.
interface ImportMetaEnv {
  readonly VITE_DATA_SOURCE?: string
}
