/**
 * Generates JSON configs (and optionally STL) for the most common vac → tool adapters from SETUP.md.
 * JSON → examples/brands/{strict,0.1mm,0.2mm}/
 * STL  → output/brands/{strict,0.1mm,0.2mm}/ (when run with --stl)
 * Naming: adapter_{vacDiam}_inner_{toolDiam}_outer_tolerance_{t}_collar|nocollar
 * Adapter height 40mm each end; totalHeight = 80 + 2 * |vacDiam - toolDiam| for print-friendly cone.
 * Inner (vac) end: variant with 5mm collar or without.
 */
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildAdapterStl } from "../core/adapter.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "../..");
const EXAMPLES_BRANDS_DIR = path.join(ROOT, "examples", "brands");
const OUTPUT_BRANDS_DIR = path.join(ROOT, "output", "brands");

const ADAPTER_HEIGHT = 40;
const WALL_THICKNESS = 2;
const COLLAR_HEIGHT = 5;
const COLLAR_RADIUS_EXTRA = 2; // collar outer = vac outer radius + this

// Vac diameter (mm), tool diameter (mm), optional tool label for filename (default = toolDiam)
const PAIRS = [
  { vacDiam: 35, toolDiam: 27 },
  { vacDiam: 35, toolDiam: 31.75, toolLabel: "32" }, // 1.25"
  { vacDiam: 35, toolDiam: 36 },
  { vacDiam: 32, toolDiam: 27 },
  { vacDiam: 32, toolDiam: 31.75, toolLabel: "32" }, // 1.25"
  { vacDiam: 36, toolDiam: 27 },
  { vacDiam: 36, toolDiam: 31.75, toolLabel: "32" }, // 1.25"
  { vacDiam: 64, toolDiam: 27 }, // 2.5" → 27mm
  { vacDiam: 64, toolDiam: 31.75, toolLabel: "32" }, // 2.5" → 1.25"
  { vacDiam: 27, toolDiam: 22 }, // optional
  { vacDiam: 35, toolDiam: 25 }, // optional
];

const TOLERANCES = [
  { value: 0, dir: "strict" },
  { value: 0.1, dir: "0.1mm" },
  { value: 0.2, dir: "0.2mm" },
];

function totalHeight(vacDiam, toolDiam) {
  const diff = Math.abs(vacDiam - toolDiam);
  return 80 + 2 * diff;
}

function buildConfig(pair, tolerance, withCollar) {
  const vacRadius = pair.vacDiam / 2;
  const toolRadius = pair.toolDiam / 2;
  const th = totalHeight(pair.vacDiam, pair.toolDiam);

  const adapter1 = {
    radius: vacRadius,
    mode: "inner",
    height: ADAPTER_HEIGHT,
    thickness: WALL_THICKNESS,
  };
  if (withCollar) {
    adapter1.collar = {
      radius: vacRadius + COLLAR_RADIUS_EXTRA,
      height: COLLAR_HEIGHT,
    };
  } else {
    adapter1.collar = false;
  }

  const adapter2 = {
    radius: toolRadius,
    mode: "outer",
    height: ADAPTER_HEIGHT,
    thickness: WALL_THICKNESS,
  };

  return {
    adapter1,
    adapter2,
    totalHeight: th,
    coneFromCollar: false,
    tolerance,
  };
}

function baseName(pair, tolerance, withCollar) {
  const toolLabel = pair.toolLabel ?? String(Math.round(pair.toolDiam));
  const tStr = tolerance.value === 0 ? "0" : String(tolerance.value).replace(".", "_");
  const collarStr = withCollar ? "collar" : "nocollar";
  return `adapter_${pair.vacDiam}_inner_${toolLabel}_outer_tolerance_${tStr}_${collarStr}`;
}

async function main() {
  const generateStl = process.argv.includes("--stl");
  let jsonCount = 0;
  let stlCount = 0;

  // Clean output so we don't leave stale files when pairs change
  try {
    const entries = await fs.readdir(OUTPUT_BRANDS_DIR, { withFileTypes: true });
    for (const e of entries) {
      if (e.name === ".gitkeep") continue;
      await fs.rm(path.join(OUTPUT_BRANDS_DIR, e.name), { recursive: true });
    }
  } catch (e) {
    if (e.code !== "ENOENT") throw e;
  }
  for (const tol of TOLERANCES) {
    const exSub = path.join(EXAMPLES_BRANDS_DIR, tol.dir);
    try {
      await fs.rm(exSub, { recursive: true });
    } catch (e) {
      if (e.code !== "ENOENT") throw e;
    }
  }

  for (const tol of TOLERANCES) {
    const jsonDir = path.join(EXAMPLES_BRANDS_DIR, tol.dir);
    await fs.mkdir(jsonDir, { recursive: true });
    if (generateStl) {
      await fs.mkdir(path.join(OUTPUT_BRANDS_DIR, tol.dir), { recursive: true });
    }

    for (const pair of PAIRS) {
      for (const withCollar of [false, true]) {
        const config = buildConfig(pair, tol.value, withCollar);
        const name = baseName(pair, tol, withCollar);
        const jsonPath = path.join(jsonDir, `${name}.json`);
        await fs.writeFile(jsonPath, JSON.stringify(config, null, 2), "utf8");
        jsonCount++;

        if (generateStl) {
          const stlPath = path.join(OUTPUT_BRANDS_DIR, tol.dir, `${name}.stl`);
          const { stl } = buildAdapterStl(config, { name });
          await fs.writeFile(stlPath, stl, "utf8");
          stlCount++;
        }
      }
    }
  }

  console.log(`Wrote ${jsonCount} JSON configs under examples/brands/{strict,0.1mm,0.2mm}/`);
  if (generateStl) {
    console.log(`Wrote ${stlCount} STL files under output/brands/{strict,0.1mm,0.2mm}/`);
  } else {
    console.log("Run with --stl to generate STL files under output/brands/ as well.");
  }
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
