import type { UserOrganization } from "@shared/proto/cline/account"
import { EmptyRequest } from "@shared/proto/cline/common"
import type React from "react"
import { createContext, useContext, useState } from "react"
import { AccountServiceClient } from "@/services/grpc-client"
export interface ClineUser {
	uid: string
	email?: string
	displayName?: string
	photoUrl?: string
	appBaseUrl?: string
	dataPrivacyPath?: string
}

export interface ClineAuthContextType {
	clineUser: ClineUser | null
	organizations: UserOrganization[] | null
	activeOrganization: UserOrganization | null
	accountSwitch: { organizationId: string | undefined; slow: boolean } | null
	accountSwitchError: string | null
	switchOrganization: (organizationId?: string) => Promise<boolean>
}

export const ClineAuthContext = createContext<ClineAuthContextType | undefined>(undefined)


const localAuthState: ClineAuthContextType = {
	clineUser: null, organizations: null, activeOrganization: null, accountSwitch: null,
	accountSwitchError: null, switchOrganization: async () => false,
}
export const ClineAuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) =>
	<ClineAuthContext.Provider value={localAuthState}>{children}</ClineAuthContext.Provider>
export const useClineAuth = () => {
	const context = useContext(ClineAuthContext)
	if (context === undefined) {
		throw new Error("useClineAuth must be used within a ClineAuthProvider")
	}
	return context
}


export const useClineSignIn = () => {
	const [isLoading, setIsLoading] = useState(false)
	const [authStatusMessage, setAuthStatusMessage] = useState<string | null>(null)

	const handleSignIn = useCallback(() => {
		try {
			setIsLoading(true)
			setAuthStatusMessage(null)

			AccountServiceClient.accountLoginClicked(EmptyRequest.create())
				.then((response) => {
					setAuthStatusMessage(response.value || "Complete sign-in in your browser.")
				})
				.catch((err) => {
					console.error("Failed to start login:", err)
					setAuthStatusMessage("Unable to start sign-in. Please try again.")
				})
				.finally(() => {
					setIsLoading(false)
				})
		} catch (error) {
			console.error("Error signing in:", error)
			setAuthStatusMessage("Unable to start sign-in. Please try again.")
			setIsLoading(false)
		}
	}, [])

	return {
		isLoginLoading: isLoading,
		authStatusMessage,
		handleSignIn,
	}
}

export const handleSignOut = async () => {
	try {
		await AccountServiceClient.accountLogoutClicked(EmptyRequest.create()).catch((err) =>
			console.error("Failed to logout:", err),
		)
	} catch (error) {
		console.error("Error signing out:", error)
		throw error
	}
}
