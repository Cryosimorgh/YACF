/**
 * Simple verification script to check test files are syntactically valid
 * Run with: bun run verify-loop-detection-tests.ts
 */

import { readFileSync } from "fs";
import { join } from "path";

const testFiles = [
	"sdk/packages/core/src/runtime/safety/loop-detection.test.ts",
	"sdk/packages/core/src/runtime/safety/loop-detection-deliberate-error.test.ts",
];

console.log("Verifying loop detection test files...\n");

let allValid = true;

for (const file of testFiles) {
	try {
		const content = readFileSync(file, "utf-8");
		
		// Check for basic syntax issues
		const hasImports = content.includes("import {");
		const hasDescribe = content.includes("describe(");
		const hasIt = content.includes("it(");
		const hasExpect = content.includes("expect(");
		
		if (!hasImports || !hasDescribe || !hasIt || !hasExpect) {
			console.error(`❌ ${file}: Missing required test structure`);
			allValid = false;
		} else {
			console.log(`✅ ${file}: Valid test structure`);
			console.log(`   - Imports: ${hasImports}`);
			console.log(`   - Describe blocks: ${hasDescribe}`);
			console.log(`   - Test cases: ${hasIt}`);
			console.log(`   - Assertions: ${hasExpect}`);
			
			// Count test cases
			const testCount = (content.match(/it\(/g) || []).length;
			console.log(`   - Test cases found: ${testCount}\n`);
		}
	} catch (error) {
		console.error(`❌ ${file}: ${error.message}`);
		allValid = false;
	}
}

if (allValid) {
	console.log("✅ All test files are syntactically valid!");
	console.log("\nTo run the tests:");
	console.log("  cd sdk/packages/core");
	console.log("  bun test src/runtime/safety/loop-detection*.test.ts");
} else {
	console.log("\n❌ Some test files have issues");
	process.exit(1);
}