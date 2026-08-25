import { build } from "esbuild";
import { execSync } from "child_process";
import { rm } from "node:fs/promises";

const sharedOptions = {
  bundle: true,
  packages: "external",
  platform: "node",
  target: "node20",
  format: "esm",
  outdir: "dist",
  sourcemap: true,
};

await rm("dist", { recursive: true, force: true });

await build({
  ...sharedOptions,
  entryPoints: ["src/index.ts"],
  banner: {
    js: "#!/usr/bin/env node",
  },
});

await build({
  ...sharedOptions,
  entryPoints: ["src/server.ts", "src/factory.ts"],
});

// Generate .d.ts declaration files
execSync("tsc --emitDeclarationOnly", { stdio: "inherit" });

console.log("Build complete");
