import type { SVGProps } from "react"
import type { Environment } from "../../../src/shared/config-types"
import CryosimorghMark from "./CryosimorghMark"

export default function Logo({ environment: _environment, ...props }: SVGProps<SVGSVGElement> & { environment?: Environment }) {
	return <CryosimorghMark {...props} />
}
