import { describeGraphPreferencesContract } from "../../application/ports/graph-preferences.contract"
import { MockGraphPreferences } from "./mock-graph-preferences"

describeGraphPreferencesContract(() => new MockGraphPreferences())
