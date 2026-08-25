import { execFileSync } from "node:child_process";

const npmCli = process.env.npm_execpath;
if (!npmCli) {
  throw new Error("npm_execpath is required; run this check through npm run verify:package");
}
const raw = execFileSync(
  process.execPath,
  [npmCli, "pack", "--dry-run", "--json", "--ignore-scripts"],
  { encoding: "utf8" },
);
const jsonStart = raw.indexOf("[");
if (jsonStart < 0) {
  throw new Error("npm pack did not return a JSON manifest");
}

const [manifest] = JSON.parse(raw.slice(jsonStart));
const paths = manifest.files.map((file) => file.path.replaceAll("\\", "/"));
const forbiddenPrefixes = [".claude/", "agent/", "src/", "tests/"];
const forbidden = paths.filter((path) =>
  forbiddenPrefixes.some((prefix) => path.startsWith(prefix)),
);
if (forbidden.length > 0) {
  throw new Error(`Package contains forbidden paths: ${forbidden.join(", ")}`);
}

for (const required of ["dist/index.js", "dist/server.js", "dist/factory.js", "LICENSE"] ) {
  if (!paths.includes(required)) {
    throw new Error(`Package is missing required file: ${required}`);
  }
}

const maxUnpackedBytes = 5 * 1024 * 1024;
if (manifest.unpackedSize > maxUnpackedBytes) {
  throw new Error(
    `Package unpacked size ${manifest.unpackedSize} exceeds ${maxUnpackedBytes} bytes`,
  );
}

console.log(
  `Package verified: ${manifest.files.length} files, ${manifest.unpackedSize} unpacked bytes`,
);
