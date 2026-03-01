import fs from "node:fs/promises";
import path from "node:path";
import { buildAdapterStl } from "../core/adapter.js";

function printHelp() {
  console.log(`
Adapter Generator (Node CLI)

Usage:
  node src/cli/index.js --input examples/test.json --output output/adapter.stl [--name adapter_name]

Required:
  --input <file>     Input JSON with adapter parameters

Optional:
  --output <path>    Output STL path (default: output/adapter.stl)
  --name <text>      STL solid name
  --help             Show help
`);
}

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (!token.startsWith("--")) {
      continue;
    }
    const key = token.slice(2);
    if (key === "help") {
      args.help = true;
      continue;
    }
    const value = argv[i + 1];
    if (value == null || value.startsWith("--")) {
      throw new Error(`Missing value for --${key}`);
    }
    args[key] = value;
    i += 1;
  }
  return args;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    printHelp();
    return;
  }

  if (!args.input) {
    throw new Error("Missing required --input <file>.");
  }

  const outputPath = args.output || path.join("output", "adapter.stl");
  const inputRaw = await fs.readFile(args.input, "utf8");
  let params;
  try {
    params = JSON.parse(inputRaw);
  } catch {
    throw new Error(`Invalid JSON in ${args.input}`);
  }

  const { stl, meta } = buildAdapterStl(params, { name: args.name });
  await fs.mkdir(path.dirname(outputPath), { recursive: true });
  await fs.writeFile(outputPath, stl, "utf8");

  console.log("STL generated successfully.");
  console.log(`Path: ${outputPath}`);
  console.log(
    `adapter1: radius=${meta.adapter1.radius}, mode=${meta.adapter1.mode}, height=${meta.adapter1.height}, thickness=${meta.adapter1.thickness}`
  );
  console.log(
    `adapter2: radius=${meta.adapter2.radius}, mode=${meta.adapter2.mode}, height=${meta.adapter2.height}, thickness=${meta.adapter2.thickness}`
  );
  console.log(`totalHeight: ${meta.totalHeight}`);
  if (meta.tolerance != null && meta.tolerance !== 0) {
    console.log(`tolerance: ${meta.tolerance}`);
  }
}

main().catch((error) => {
  console.error(`Error: ${error.message}`);
  process.exitCode = 1;
});
