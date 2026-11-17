import { describeWorkspaceStoreContract } from "../../application/ports/workspace-store.contract"
import { MockWorkspaceStore } from "./mock-workspace-store"

describeWorkspaceStoreContract(() => new MockWorkspaceStore())
