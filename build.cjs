const path = require("node:path");
const fs = require("node:fs");
const localDependencies = process.env.SPRITESHEET_BUILD_DEPENDENCIES;
const esbuild = require(localDependencies ? path.join(localDependencies, "esbuild") : "esbuild");

async function build() {
  const shared = { bundle: true, nodePaths: localDependencies ? [localDependencies] : [] };
  await Promise.all([
    esbuild.build({ ...shared, entryPoints: ["extension.cjs"], outfile: "dist/extension.cjs", platform: "node", external: ["vscode"], target: "node20" }),
    esbuild.build({ ...shared, entryPoints: ["main.tsx"], outfile: "dist/viewer.js", platform: "browser", jsx: "automatic", target: "chrome124", minify: true, define: { "process.env.NODE_ENV": '"production"' }, legalComments: "linked" })
  ]);
  fs.copyFileSync("mark.svg", "dist/mark.svg");
}
build().catch(error => { console.error(error); process.exitCode = 1; });

