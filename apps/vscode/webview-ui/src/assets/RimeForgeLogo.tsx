// Modified by RimeForge contributors. See repository MODIFIED_FILES.md.
import type { SVGProps } from "react"
import type { Environment } from "../../../src/shared/config-types"
import RimeForgeMark from "./RimeForgeMark"

export default function Logo({ environment: _environment, ...props }: SVGProps<SVGSVGElement> & { environment?: Environment }) {
	return <RimeForgeMark {...props} />
}
