export function isRimeforgeManagedProvider(provider: string | undefined) {
	return provider === "rimeforge" || provider === "rimeforge-pass"
}
