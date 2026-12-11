import { build } from "esbuild";
import { cp, mkdir } from "node:fs/promises";
import path from "node:path";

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
  sourcemap: true
});

await Promise.all([
  cp("manifest.json", path.join(distDir, "manifest.json")),
  cp("src/options/options.html", path.join(distDir, "options.html")),
  cp("src/options/options.css", path.join(distDir, "options.css"))
]);

console.log("Built extension into dist/");
