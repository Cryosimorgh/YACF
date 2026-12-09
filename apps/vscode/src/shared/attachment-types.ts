// Modified by RimeForge contributors. See repository MODIFIED_FILES.md.
// Shared picker and drag/drop policy. Keep supported formats in one place.
export const IMAGE_EXTENSIONS = ["png", "jpg", "jpeg", "webp"] as const
export const ARCHIVE_EXTENSIONS = [
	"zip", "zipx", "rar", "7z", "tar", "gz", "gzip", "tgz", "bz2", "bzip2", "tbz", "tbz2",
	"xz", "txz", "zst", "zstd", "tzst", "lz", "lzma", "tlz", "lz4", "br", "z", "cab", "ar", "cpio", "jar", "war", "ear",
] as const
export const SOURCE_EXTENSIONS = [
	"py", "pyw", "pyi", "js", "jsx", "mjs", "cjs", "ts", "tsx", "mts", "cts", "lua", "luau",
	"sh", "bash", "zsh", "fish", "ksh", "csh", "tcsh", "ps1", "psm1", "psd1", "bat", "cmd", "rb", "rake", "gemspec",
	"pl", "pm", "t", "php", "phtml", "r", "rmd", "qmd", "jl", "tcl", "awk", "sed", "vbs", "vbe", "ahk", "applescript",
	"groovy", "gradle", "gvy", "gsh", "scala", "sc", "kt", "kts", "java", "cs", "csx", "fs", "fsx", "fsi", "vb",
	"c", "h", "cc", "cpp", "cxx", "hh", "hpp", "hxx", "inl", "ipp", "tpp", "m", "mm", "swift", "go", "rs", "zig",
	"dart", "ex", "exs", "erl", "hrl", "hs", "lhs", "ml", "mli", "clj", "cljs", "cljc", "edn", "lisp", "el", "scm", "rkt",
	"nim", "cr", "d", "v", "odin", "pas", "pp", "ada", "adb", "ads", "f", "f90", "f95", "f03", "for", "cob", "cbl",
	"asm", "s", "inc", "sql", "psql", "graphql", "gql", "proto", "sol", "move", "gd", "gdshader", "shader", "hlsl",
	"glsl", "vert", "frag", "comp", "wgsl", "cu", "cuh", "cl", "metal", "compute", "uxml", "uss",
	"html", "htm", "css", "scss", "sass", "less", "vue", "svelte", "astro", "ejs", "hbs", "liquid", "twig", "jinja", "jinja2", "j2",
	"yaml", "yml", "toml", "ini", "cfg", "conf", "properties", "env", "editorconfig", "gitignore", "gitattributes", "dockerignore",
	"cmake", "mk", "make", "nix", "tf", "tfvars", "hcl", "bicep", "sbt", "bazel", "bzl", "jsonc", "json5", "jsonl", "ndjson",
	"tsv", "rst", "tex", "org", "adoc", "diff", "patch", "http", "rest", "sln", "csproj", "fsproj", "vcxproj", "nuspec",
	"nu", "rexx", "raku", "p6", "psgi", "sas", "do", "mata", "stan", "oct", "scilab", "sce", "sci", "coffee", "litcoffee",
] as const
export const DOCUMENT_EXTENSIONS = [
	"xml", "json", "txt", "log", "md", "docx", "ipynb", "pdf", "xlsx", "csv",
	...SOURCE_EXTENSIONS, ...ARCHIVE_EXTENSIONS,
] as const
export const MAX_ATTACHMENT_BYTES = 20 * 1000 * 1024
const extensionless = new Set(["dockerfile", "containerfile", "makefile", "gnumakefile", "rakefile", "gemfile", "vagrantfile", "jenkinsfile", "procfile", "justfile", "meson.build", "build", "workspace", "license", "readme", "configure", "gradlew", "gradlew.bat", "bun.lock", "go.mod", "go.sum", "cargo.lock", "package-lock.json"])
export function isArchiveAttachment(name: string): boolean {
	const ext = name.split(".").pop()?.toLowerCase()
	return name.includes(".") && !!ext && (ARCHIVE_EXTENSIONS as readonly string[]).includes(ext)
}
export function attachmentKind(name: string): "image" | "file" | undefined {
	const base = name.split(/[\\/]/).pop()?.toLowerCase() ?? ""
	if (extensionless.has(base) || base.startsWith("dockerfile.")) return "file"
	const ext = base.split(".").pop()
	if (!base.includes(".") || !ext) return undefined
	if ((IMAGE_EXTENSIONS as readonly string[]).includes(ext)) return "image"
	if ((DOCUMENT_EXTENSIONS as readonly string[]).includes(ext)) return "file"
	return undefined
}
