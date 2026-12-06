import type { SVGProps } from "react"
import type { Environment } from "../../../src/shared/config-types"
import RimeforgeMark from "./RimeforgeMark"

export default function Logo({ environment: _environment, ...props }: SVGProps<SVGSVGElement> & { environment?: Environment }) {
	return <RimeforgeMark {...props} />
}
