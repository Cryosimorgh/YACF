// Modified by RimeForge contributors. See repository MODIFIED_FILES.md.
/** Only explicit directives from direct user input, not tool output or quoted excerpts. */
export function extractStandingInstructions(prompt: string): string[] {
	const direct = prompt.replace(/\[context\][\s\S]*?\[\/context\]/gi, "");
	const results = new Set<string>();
	let fence: string | undefined;
	for (const line of direct.split(/\r?\n/)) {
		const delimiter = line.trim().match(/^(\x60{3,}|~{3,})/);
		if (delimiter) {
			if (!fence) fence = delimiter[1][0];
			else if (fence === delimiter[1][0]) fence = undefined;
			continue;
		}
		if (fence || /^\s*(?:>|["'\x60]|[-*]\s*["'\x60])/.test(line)) continue;
		const match = line.match(/(?:^|[.!?]\s+)\s*(?:[-*]\s+)?(?:(?:also|please|and)[,\s]+)*remember\s+to\s+always\b[\s,:-]*(.+)$/i);
		if (!match) continue;
		const instruction = match[1].trim();
		if (instruction) results.add("Always " + instruction);
	}
	return [...results];
}
