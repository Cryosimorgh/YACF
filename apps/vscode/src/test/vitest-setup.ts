// Modified by RimeForge contributors. See repository MODIFIED_FILES.md.
// Under vitest, `@rimeforge/core` is aliased to src/test/rimeforge-core-vitest-stub.ts
// (see vitest.config.ts), which holds models.json state in memory and exposes
// the stub-only `resetModelsFileState` — hence the cast below.
import * as RimeforgeCore from "@rimeforge/core"
import { resetRegistry } from "@rimeforge/llms"
import { beforeEach } from "vitest"

const { resetModelsFileState } = RimeforgeCore as typeof RimeforgeCore & { resetModelsFileState(): void }

beforeEach(() => {
	resetModelsFileState()
	// The stub's syncStoredProviderRegistration mutates the real shared
	// @rimeforge/llms registry; reset it so registrations never leak across tests.
	resetRegistry()
})
