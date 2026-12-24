export interface RimeforgeClientIdentity {
	name?: string;
	version?: string;
	platform?: string;
	platformVersion?: string;
}

interface RimeforgeClientIdentityGlobal {
	__rimeforgeClientIdentity?: RimeforgeClientIdentity;
}

function identityHolder(): RimeforgeClientIdentityGlobal {
	return globalThis as RimeforgeClientIdentityGlobal;
}

export function setRimeforgeClientIdentity(
	identity: RimeforgeClientIdentity | undefined,
): void {
	identityHolder().__rimeforgeClientIdentity = identity;
}

export function getRimeforgeClientIdentity(): RimeforgeClientIdentity | undefined {
	return identityHolder().__rimeforgeClientIdentity;
}
