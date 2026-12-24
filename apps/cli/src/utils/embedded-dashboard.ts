declare const __RIMEFORGE_DASHBOARD_RUNTIME_DIR__: string | undefined;

export function resolveEmbeddedDashboard(): string | undefined {
	return typeof __RIMEFORGE_DASHBOARD_RUNTIME_DIR__ === "undefined"
		? undefined
		: __RIMEFORGE_DASHBOARD_RUNTIME_DIR__;
}
