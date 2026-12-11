import { build } from "esbuild";
import { execFile } from "node:child_process";
import { cp, mkdir, readFile, rm } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);
const shouldPackage = process.argv.includes("--package");

const distDir = path.resolve("dist");
await mkdir(distDir, { recursive: true });

// Service worker uses "type": "module" in manifest.json -> ESM format.
// Content scripts, MAIN-world page script, and dashboard script MUST use IIFE
// so they run safely as classic scripts without polluting global scope or failing on ESM syntax.
await Promise.all([
  build({
    entryPoints: {
      background: "src/background/index.ts"
    },
    outdir: distDir,
    bundle: true,
    format: "esm",
    target: ["chrome120"],
    minify: false,
    sourcemap: !shouldPackage
  }),
  build({
    entryPoints: {
      content: "src/content/index.ts",
      "page-context": "src/page/index.ts",
      dashboard: "src/dashboard/index.ts"
    },
    outdir: distDir,
    bundle: true,
    format: "iife",
    target: ["chrome120"],
    minify: false,
    sourcemap: !shouldPackage
  })
]);

await Promise.all([
  cp("manifest.json", path.join(distDir, "manifest.json")),
  cp("dashboard.html", path.join(distDir, "dashboard.html")),
  cp("assets/icons", path.join(distDir, "icons"), { recursive: true })
]);

console.log("Built extension into dist/");

if (shouldPackage) {
  const pkg = JSON.parse(await readFile("package.json", "utf8"));
  const releaseDir = path.resolve("release");
  await mkdir(releaseDir, { recursive: true });
  const zipPath = path.join(releaseDir, `yt-whos-watching-v${pkg.version}.zip`);
  await rm(zipPath, { force: true });
  await execFileAsync("zip", ["-r", "-q", zipPath, ".", "-x", "*.map", "*.DS_Store"], {
    cwd: distDir
  });
  console.log(`Packaged Chrome Web Store zip: ${zipPath}`);
}
