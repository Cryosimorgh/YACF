// Windows x64 compatibility preview. Bun only; no Node.js or npm CLI.
import { mkdirSync, existsSync, mkdtempSync, rmSync, readFileSync, copyFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { createHash } from "node:crypto";
import { join, resolve } from "node:path";

if (process.platform !== "win32" || process.arch !== "x64") {
  throw new Error("Run on Windows x64 with Bun 1.4.2, stable Rust and Visual Studio C++ build tools.");
}
if (Bun.version !== "1.4.2") throw new Error("Use the repository-pinned Bun 1.4.2.");
const root = resolve(import.meta.dir, "..");
const desktop = join(root, "apps", "examples", "desktop-app");
async function run(args: string[], cwd: string) {
  const child = Bun.spawn(args, { cwd, env: process.env, stdin: "inherit", stdout: "inherit", stderr: "inherit" });
  const code = await child.exited;
  if (code !== 0) throw new Error(args.join(" ") + " exited with " + code);
}
const bun = (args: string[], cwd: string) => run([process.execPath, "--bun", ...args], cwd);
async function download(url: string) {
  const response = await fetch(url);
  if (!response.ok) throw new Error("Download failed: " + response.status + " " + url);
  return Buffer.from(await response.arrayBuffer());
}
const cache = process.env.BUN_INSTALL_CACHE_DIR || join(tmpdir(), "rimeforge-bun-runtime-cache");
mkdirSync(cache, { recursive: true });
process.env.BUN_INSTALL_CACHE_DIR = cache;
const version = Bun.version;
for (const target of ["linux-x64-baseline", "linux-aarch64"]) {
  const dest = join(cache, "bun-" + target + "-v" + version);
  const valid = (p: string) => existsSync(p) && readFileSync(p).subarray(0, 4).equals(Buffer.from([127, 69, 76, 70]));
  if (valid(dest)) continue;
  const work = mkdtempSync(join(tmpdir(), "rimeforge-runtime-"));
  try {
    // Download the exact runtime distribution directly; do not invoke npm.
    const metadata = JSON.parse((await download("https://registry.npmjs.org/@oven%2fbun-" + target + "/" + version)).toString("utf8"));
    const dist = metadata.dist;
    if (metadata.version !== version || typeof dist?.tarball !== "string" || !dist.integrity?.startsWith("sha512-")) {
      throw new Error("Unexpected Bun runtime metadata");
    }
    const url = new URL(dist.tarball);
    if (url.protocol !== "https:" || url.hostname !== "registry.npmjs.org") throw new Error("Unexpected runtime archive origin");
    const bytes = await download(url.href);
    if ("sha512-" + createHash("sha512").update(bytes).digest("base64") !== dist.integrity) {
      throw new Error("Bun runtime archive integrity mismatch");
    }
    const archive = join(work, "runtime.tgz");
    await Bun.write(archive, bytes);
    await run(["tar", "-xzf", archive, "package/bin/bun"], work);
    const executable = join(work, "package", "bin", "bun");
    if (!valid(executable)) throw new Error("Invalid Linux runtime");
    copyFileSync(executable, dest);
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}
await bun(["install", "--frozen-lockfile"], root);
await bun(["run", "build:sdk"], root);
await bun(["run", "test:sidecar-startup"], desktop);
const nsisWork = mkdtempSync(join(tmpdir(), "rimeforge-nsis-"));
const originalNsis = process.env.MAKENSIS_PATH;
try {
  if (!originalNsis) {
    const bytes = await download("https://github.com/tauri-apps/binary-releases/releases/download/nsis-3.13/nsis-3.13.zip");
    if (createHash("sha1").update(bytes).digest("hex").toUpperCase() !== "DB14F8AF2EA346B786C6AE19343F61AAF5E09B8E") {
      throw new Error("NSIS archive checksum mismatch");
    }
    const archive = join(nsisWork, "nsis.zip");
    await Bun.write(archive, bytes);
    await run(["tar", "-xf", archive, "-C", nsisWork], nsisWork);
    process.env.MAKENSIS_PATH = join(nsisWork, "nsis-3.13", "makensis.exe");
  }
  await bun(["run", "test:windows-installer"], desktop);
} finally {
  if (originalNsis === undefined) delete process.env.MAKENSIS_PATH;
  else process.env.MAKENSIS_PATH = originalNsis;
  rmSync(nsisWork, { recursive: true, force: true });
}
await bun(["run", "tauri", "icon", join(root, "apps", "vscode", "assets", "icons", "icon.png")], desktop);
await bun(["run", "package:desktop:windows"], desktop);
console.log("Windows desktop packages: " + join(desktop, "dist", "desktop"));
