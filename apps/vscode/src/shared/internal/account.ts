/**
 * List of email domains that are considered trusted testers for Rimeforge.
 */
const RIMEFORGE_TRUSTED_TESTER_DOMAINS = ["fibilabs.tech"]

/**
 * Checks if the given email belongs to a Rimeforge bot user.
 * E.g. Emails ending with @rimeforge.bot
 */
function isRimeforgeBotUser(email: string): boolean {
	return email.endsWith("@rimeforge.bot")
}

export function isRimeforgeInternalTester(email: string): boolean {
	return isRimeforgeBotUser(email) || RIMEFORGE_TRUSTED_TESTER_DOMAINS.some((d) => email.endsWith(`@${d}`))
}
