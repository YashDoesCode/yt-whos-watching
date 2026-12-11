import { build } from "esbuild";
import { execFile } from "node:child_process";
import { cp, mkdir, readFile, rm } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);
const shouldPackage = process.argv.includes("--package");

const distDir = path.resolve("dist");
await mkdir(distDir, { recursive: true });

await build({
  entryPoints: {
    background: "src/background/index.ts",
    content: "src/content/index.ts",
    "page-context": "src/page/index.ts",
    options: "src/options/index.ts"
  },
  outdir: distDir,
  bundle: true,
  format: "esm",
  target: ["chrome120"],
  minify: false,
  sourcemap: !shouldPackage
});

await Promise.all([
  cp("manifest.json", path.join(distDir, "manifest.json")),
  cp("src/options/options.html", path.join(distDir, "options.html")),
  cp("src/options/options.css", path.join(distDir, "options.css")),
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
