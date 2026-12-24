// Modified by RimeForge contributors. See repository MODIFIED_FILES.md.
import { EmptyRequest } from "@shared/proto/rimeforge/common"
import { VSCodeLink } from "@vscode/webview-ui-toolkit/react"
import { PLATFORM_CONFIG } from "@/config/platform.config"
import { FileServiceClient } from "@/services/grpc-client"
import Section from "../Section"

interface AboutSectionProps {
	version: string
	extensionVariant?: "legacy" | "next"
	renderSectionHeader: (tabId: string) => JSX.Element | null
}

const VARIANT_LABELS: Record<"legacy" | "next", string> = {
	legacy: "Legacy",
	next: "Next",
}

const AboutSection = ({ version, extensionVariant, renderSectionHeader }: AboutSectionProps) => {
	return (
		<div>
			{renderSectionHeader("about")}
			<Section>
				<div className="flex px-4 flex-col gap-2">
					<h2 className="text-lg font-semibold">
						RimeForge v{version}
						{extensionVariant && (
							<span className="ml-2 text-sm font-normal text-description">
								({VARIANT_LABELS[extensionVariant]})
							</span>
						)}
					</h2>
					<p>
						An AI assistant that can use your CLI and Editor. RimeForge can handle complex software development tasks
						step-by-step with tools that let him create & edit files, explore large projects, use the browser, and
						execute terminal commands (after you grant permission).
					</p>

					<h3 className="text-md font-semibold">Development</h3>
					<p>
						<VSCodeLink href="https://github.com/Cryosimorgh/YACF">Source code</VSCodeLink>
						{" • "}
						<VSCodeLink href="https://github.com/Cryosimorgh/YACF/issues">Issues</VSCodeLink>
						{" • "}
						<VSCodeLink href="https://github.com/Cryosimorgh/YACF/releases">Releases</VSCodeLink>
					</p>
					<h3 className="text-md font-semibold">Resources</h3>
					<p>
						<VSCodeLink href="https://github.com/Cryosimorgh/YACF#readme">Documentation</VSCodeLink>
						{PLATFORM_CONFIG.supportsThirdPartyNotices && (
							<>
								{" • "}
								<VSCodeLink
									href="#"
									onClick={(e) => {
										e.preventDefault()
										FileServiceClient.openThirdPartyNotices(EmptyRequest.create()).catch(console.error)
									}}>
									Third-Party Notices
								</VSCodeLink>
							</>
						)}
					</p>
				</div>
			</Section>
		</div>
	)
}

export default AboutSection
