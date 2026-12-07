// Modified by RimeForge contributors. See repository MODIFIED_FILES.md.
import type { ProviderConfigFieldKey } from "@rimeforge/core";

/** Render order for provider config fields and Tab cycling. */
export const FIELD_ORDER: ProviderConfigFieldKey[] = [
	"awsRegion",
	"baseUrl",
	"azureApiVersion",
	"apiKey",
	"awsProfile",
	"sapClientId",
	"sapClientSecret",
	"sapTokenUrl",
	"sapResourceGroup",
	"sapDeploymentId",
];
