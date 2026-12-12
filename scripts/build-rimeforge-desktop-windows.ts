// Windows x64 local preview build. No VS Code or upstream release credentials.
import { mkdirSync, existsSync, mkdtempSync, rmSync, readFileSync, copyFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { createHash } from "node:crypto";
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
// Match the existing Windows installer regression test's pinned NSIS.
const nsisDefault = "C:/Program Files (x86)/NSIS/makensis.exe";
const nsisWork = mkdtempSync(join(tmpdir(), "rimeforge-nsis-"));
try {
  if (!process.env.MAKENSIS_PATH && !existsSync(nsisDefault)) {
    const response = await fetch("https://github.com/tauri-apps/binary-releases/releases/download/nsis-3.13/nsis-3.13.zip");
    if (!response.ok) throw new Error("Failed to download NSIS: " + response.status);
    const bytes = Buffer.from(await response.arrayBuffer());
    if (createHash("sha1").update(bytes).digest("hex").toUpperCase() !== "DB14F8AF2EA346B786C6AE19343F61AAF5E09B8E") {
      throw new Error("NSIS archive checksum mismatch");
    }
    const archive = join(nsisWork, "nsis.zip");
    await Bun.write(archive, bytes);
    await // Windows x64 local preview build. No VS Code or upstream release credentials.
import { mkdirSync, existsSync, mkdtempSync, rmSync, readFileSync, copyFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { createHash } from "node:crypto";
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
tar -xf ${archive} -C ${nsisWork}`;
    process.env.MAKENSIS_PATH = join(nsisWork, "nsis-3.13", "makensis.exe");
  }
  await // Windows x64 local preview build. No VS Code or upstream release credentials.
import { mkdirSync, existsSync, mkdtempSync, rmSync, readFileSync, copyFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { createHash } from "node:crypto";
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
bun run test:windows-installer`.cwd(desktop);
} finally {
  rmSync(nsisWork, { recursive: true, force: true });
}
await $`bun run tauri icon ${join(root, "apps", "vscode", "assets", "icons", "icon.png")}`.cwd(desktop);
await $`bun run package:desktop:windows`.cwd(desktop);
console.log("Windows desktop packages: " + join(desktop, "dist", "desktop"));
