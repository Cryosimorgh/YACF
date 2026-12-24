// Modified by RimeForge contributors. See repository MODIFIED_FILES.md.
import type { UserOrganization } from "@shared/proto/rimeforge/account"
import type React from "react"
import { createContext, useContext } from "react"
export interface RimeforgeUser {
	uid: string
	email?: string
	displayName?: string
	photoUrl?: string
	appBaseUrl?: string
	dataPrivacyPath?: string
}

export interface RimeforgeAuthContextType {
	rimeforgeUser: RimeforgeUser | null
	organizations: UserOrganization[] | null
	activeOrganization: UserOrganization | null
	accountSwitch: { organizationId: string | undefined; slow: boolean } | null
	accountSwitchError: string | null
	switchOrganization: (organizationId?: string) => Promise<boolean>
}

export const RimeforgeAuthContext = createContext<RimeforgeAuthContextType | undefined>(undefined)

const localAuthState: RimeforgeAuthContextType = {
	rimeforgeUser: null,
	organizations: null,
	activeOrganization: null,
	accountSwitch: null,
	accountSwitchError: null,
	switchOrganization: async () => false,
}
export const RimeforgeAuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => (
	<RimeforgeAuthContext.Provider value={localAuthState}>{children}</RimeforgeAuthContext.Provider>
)
export const useRimeforgeAuth = () => {
	const context = useContext(RimeforgeAuthContext)
	if (context === undefined) {
		throw new Error("useRimeforgeAuth must be used within a RimeforgeAuthProvider")
	}
	return context
}

export const useRimeforgeSignIn = () => ({
	isLoginLoading: false,
	authStatusMessage: null as string | null,
	handleSignIn: () => {},
})
export const handleSignOut = async () => {}
