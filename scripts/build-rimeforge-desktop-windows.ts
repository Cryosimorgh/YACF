// Windows x64 local preview build. No VS Code or upstream release credentials.
import { mkdirSync, existsSync, mkdtempSync, rmSync, readFileSync, copyFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { $ } from "bun";

if (process.platform !== "win32" || process.arch !== "x64") {
  throw new Error("Run this build on Windows x64 with Bun 1.4.2, Node >=22, stable Rust and Visual Studio C++ build tools.");
}
const root = resolve(import.meta.dir, "..");
const desktop = join(root, "apps", "examples", "desktop-app");
const cache = process.env.BUN_INSTALL_CACHE_DIR || join(tmpdir(), "rimeforge-bun-runtime-cache");
mkdirSync(cache, { recursive: true });
process.env.BUN_INSTALL_CACHE_DIR = cache;
const version = Bun.version;
for (const target of ["linux-x64-baseline", "linux-aarch64"]) {
  const dest = join(cache, `bun-${target}-v${version}`);
  const valid = (p: string) => existsSync(p) && readFileSync(p).subarray(0, 4).equals(Buffer.from([127, 69, 76, 70]));
  if (valid(dest)) continue;
  const work = mkdtempSync(join(tmpdir(), "rimeforge-runtime-"));
  try {
    // The existing upstream Windows build uses these identical npm-distributed
    // runtimes to avoid Bun's Windows cross-target archive extraction bug.
    const archive = (await $`npm pack @oven/bun-${target}@${version} --silent`.cwd(work).text()).trim().split(/\r?\n/).at(-1);
    if (!archive || !archive.endsWith(".tgz")) throw new Error("Bun runtime archive not found");
    await $`tar -xzf ${join(work, archive)} package/bin/bun`.cwd(work);
    const executable = join(work, "package", "bin", "bun");
    if (!valid(executable)) throw new Error("Invalid Linux runtime");
    copyFileSync(executable, dest);
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}
await $`bun install --frozen-lockfile`.cwd(root);
await $`bun run build:sdk`.cwd(root);
await $`bun run test:sidecar-startup`.cwd(desktop);
await $`bun run test:windows-installer`.cwd(desktop);
await $`bun run tauri icon ${join(root, "apps", "vscode", "assets", "icons", "icon.png")}`.cwd(desktop);
await $`bun run package:desktop:windows`.cwd(desktop);
console.log("Windows desktop packages: " + join(desktop, "dist", "desktop"));
