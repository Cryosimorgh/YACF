// Modified by RimeForge contributors. See repository MODIFIED_FILES.md.
import type {
	FeatureFlagsAndPayloads,
	FeatureFlagsSettings,
	IFeatureFlagsProvider,
} from "@rimeforge/shared";

export class NoOpFeatureFlagsProvider implements IFeatureFlagsProvider {
	async getAllFlagsAndPayloads(): Promise<FeatureFlagsAndPayloads> {
		return {};
	}

	enabled = false;

	getSettings(): FeatureFlagsSettings {
		return { enabled: false, timeoutMs: 1000 };
	}

	async dispose(): Promise<void> {}
}
