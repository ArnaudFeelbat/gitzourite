import en from "./en.json"
import fr from "./fr.json"

// fr.json is the source and en.json must carry exactly its keys. Each check
// fails the build in one direction: a key English lacks, or one only it has.
const english = en satisfies typeof fr
const french = fr satisfies typeof en

/** The `common` namespace: what the shell and shared components show. */
export const commonLocales = { fr: french, en: english }
