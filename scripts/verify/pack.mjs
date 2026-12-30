import fs from "node:fs/promises";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { resolveLogger } from "@package/logger-adapter";

const log = resolveLogger({ source: "@trebired/startup" });

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const tempRoot = path.join(rootDir, ".tmp", "verify-pack");
const npmCacheDir = path.join(tempRoot, "npm-cache");
const packageJsonBackupPath = path.join(rootDir, ".tmp", "package.json.backup");
const loggerAdapterDir = path.join(rootDir, "..", "logger-adapter");
const resultDir = path.join(rootDir, "..", "result");
const utilsDir = path.join(rootDir, "..", "utils");
const nodeTypesDir = path.join(rootDir, "node_modules", "@types", "node");
const tscBin = path.join(rootDir, "node_modules", "typescript", "bin", "tsc");

async function main() {
  await resetTempRoot();
  const tarballPath = packPackage();
  const tarballEntries = listTarEntries(tarballPath);
  const packedPackageJson = readPackedPackageJson(tarballPath);
  validatePackedEntrypoints(packedPackageJson, tarballEntries);
  validatePackedImports(packedPackageJson, tarballEntries);
  await runConsumerSmokeTest(tarballPath);
  log.info("verify.pack", "Pack verification succeeded.");
}

async function resetTempRoot() {
  await fs.rm(tempRoot, { force: true, recursive: true });
  await fs.mkdir(npmCacheDir, { recursive: true });
}

function packPackage() {
  const stdoutPath = path.join(tempRoot, "pack-output.json");
  try {
    execFileSync("sh", ["-lc", `npm pack --json --pack-destination ${shellEscape(tempRoot)} > ${shellEscape(stdoutPath)}`], {
        ...createNpmOptions(rootDir),
        stdio: ["ignore", "inherit", "inherit"],
    });
  } catch (error) {
    restorePackageJsonFromBackup();
    throw error;
  }
  const stdout = execFileSync("cat", [stdoutPath], { encoding: "utf8" });
  const parsed = JSON.parse(stdout);
  const [entry] = Array.isArray(parsed) ? parsed : Object.values(parsed || {});
  if (!entry?.filename) throw new Error("npm pack did not return a tarball filename.");
  return path.join(tempRoot, path.basename(entry.filename));
}

function listTarEntries(tarballPath) {
  const stdout = execFileSync("tar", ["-tf", tarballPath], { encoding: "utf8" });
  return new Set(stdout.split("\n").map((entry) => entry.trim()).filter(Boolean));
}

function readPackedPackageJson(tarballPath) {
  const stdout = execFileSync("tar", ["-xOf", tarballPath, "package/package.json"], {
      encoding: "utf8",
  });
  return JSON.parse(stdout);
}

function validatePackedEntrypoints(packageJson, tarballEntries) {
  const targets = collectEntrypointTargets(packageJson);
  for (const target of targets) {
    assertTarEntryExists(tarballEntries, target, `Missing packed entrypoint target: ${target}`);
  }
}

function collectEntrypointTargets(packageJson) {
  const targets = new Set();
  addTarget(targets, packageJson.main);
  addTarget(targets, packageJson.types);
  for (const value of Object.values(packageJson.exports || {})) collectExportTargets(value, targets);
  return targets;
}

function collectExportTargets(value, targets) {
  if (!value) return;
  if (typeof value === "string") return addTarget(targets, value);
  for (const nested of Object.values(value)) collectExportTargets(nested, targets);
}

function addTarget(targets, value) {
  if (typeof value === "string" && value.length > 0) targets.add(value);
}

function validatePackedImports(packageJson, tarballEntries) {
  for (const [alias, target] of Object.entries(packageJson.imports || {})) {
    if (typeof target !== "string") continue;
    if (target.includes("./src/")) throw new Error(`Packed import ${alias} points at source.`);
    assertTarEntryExists(tarballEntries, target, `Packed import is missing for ${alias}: ${target}`);
  }
}

function assertTarEntryExists(tarballEntries, packagePath, message) {
  const normalized = `package/${String(packagePath).replace(/^\.\//u, "")}`;
  if (!tarballEntries.has(normalized)) throw new Error(message);
}

async function runConsumerSmokeTest(tarballPath) {
  const consumerDir = path.join(tempRoot, "consumer");
  await fs.mkdir(consumerDir, { recursive: true });
  await writeConsumerPackageJson(consumerDir, tarballPath);
  await writeConsumerSourceFiles(consumerDir);
  await writeConsumerTsconfig(consumerDir);
  runConsumerInstall(consumerDir);
  runConsumerTypecheck(consumerDir);
  runConsumerRuntime(consumerDir);
}

async function writeConsumerPackageJson(consumerDir, tarballPath) {
  await fs.writeFile(path.join(consumerDir, "package.json"), JSON.stringify({
        name: "startup-pack-smoke",
        private: true,
        type: "module",
        dependencies: {
          "@package/logger-adapter": `file:${loggerAdapterDir}`,
          "@package/result": `file:${resultDir}`,
          "@trebired/utils": `file:${utilsDir}`,
          "@trebired/startup": `file:${tarballPath}`,
        },
        devDependencies: {
          "@types/node": `file:${nodeTypesDir}`,
        },
      }, null, 2));
}

async function writeConsumerSourceFiles(consumerDir) {
  const startupImport = [
    "import {",
    "  checkRequirements,",
    "  createStartupRuntime,",
    "  defineConfig,",
    "  runStartup,",
    '} from "@trebired/startup";',
    'import { loadConfig } from "@trebired/startup/config";',
  ].join("\n");
  await fs.writeFile(path.join(consumerDir, "index.ts"), [
      startupImport,
      "",
      "const config = defineConfig({ forVersion: '0.5.0' });",
      "void config;",
      "void checkRequirements;",
      "void createStartupRuntime;",
      "void runStartup;",
      "void loadConfig;",
    ].join("\n"));
  await fs.writeFile(path.join(consumerDir, "runtime.mjs"), [
      startupImport,
      "",
      "console.log(typeof runStartup, typeof loadConfig, typeof defineConfig);",
    ].join("\n"));
}

async function writeConsumerTsconfig(consumerDir) {
  await fs.writeFile(path.join(consumerDir, "tsconfig.json"), JSON.stringify({
        compilerOptions: {
          lib: ["ES2020"],
          module: "ESNext",
          moduleResolution: "Bundler",
          noEmit: true,
          target: "ES2020",
          types: ["node"],
        },
        include: ["./index.ts"],
      }, null, 2));
}

function runConsumerInstall(consumerDir) {
  execFileSync("npm", ["install", "--ignore-scripts"], {
      ...createNpmOptions(consumerDir),
      stdio: "inherit",
  });
}

function runConsumerTypecheck(consumerDir) {
  execFileSync(process.execPath, [tscBin, "-p", "tsconfig.json"], {
      cwd: consumerDir,
      stdio: "inherit",
  });
}

function runConsumerRuntime(consumerDir) {
  execFileSync(process.execPath, ["runtime.mjs"], { cwd: consumerDir, stdio: "inherit" });
}

function createNpmOptions(cwd) {
  return {
    cwd,
    env: {
      ...process.env,
      npm_config_cache: npmCacheDir,
    },
  };
}

function shellEscape(value) {
  return `'${String(value).replace(/'/gu, `'\\''`)}'`;
}

function restorePackageJsonFromBackup() {
  execFileSync(process.execPath, ["-e", [
        "const fs = require('fs');",
        `const backup = ${JSON.stringify(packageJsonBackupPath)};`,
        `const target = ${JSON.stringify(path.join(rootDir, "package.json"))};`,
        "if (fs.existsSync(backup)) fs.copyFileSync(backup, target);",
      ].join(" ")], { stdio: "inherit" });
}

await main();
