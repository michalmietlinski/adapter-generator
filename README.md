# Adapter Generator

Parametric 3D adapter generator for connecting two circular interfaces (e.g. vacuum hose ↔ power-tool dust port). Outputs STL for 3D printing. All dimensions in mm.

For common vacuum and power-tool sizes, see [SETUP.md](SETUP.md).

**Print:** [Adapters collection on Printables](https://www.printables.com/model/1622496-adapters-collection-with-generator-different-toler) (STL pack + generator).

## Quick start

```bash
npm install
npm run generate -- --input examples/test.json --output output/adapter.stl
```

Optional: `--name adapter_name` for the STL solid name. Generated STL path defaults to `output/adapter.stl`. Brand adapter configs live in `examples/brands/`; generated STL for those go to `output/brands/`.

## CLI

```
node src/cli/index.js --input <file> [--output <path>] [--name <text>] [--help]
```

- **--input** (required) – JSON file with adapter parameters  
- **--output** – STL path (default: `output/adapter.stl`)  
- **--name** – STL solid name  
- **--help** – Show help  

## Core parameters

### Adapter 1 & 2

- **radius** – Interface radius (mm). For vac↔tool: typically **inner** on vac side (plug into hose), **outer** on tool side (tool stub goes into adapter).
- **mode** – `"inner"` or `"outer"`
  - **inner**: outer dimension fixed → outer radius = `radius`, inner = `radius - thickness` (plug into a hole/hose).
  - **outer**: inner dimension fixed → inner radius = `radius`, outer = `radius + thickness` (hole receives a stub).
- **height** – Height of that adapter section (mm).
- **thickness** – Wall thickness (mm).
- **collar** – Optional, only when `mode === "inner"`. `false` or `{ "radius": number, "height": number }`. Collar extends beyond the washer for a tighter fit; `collar.height` must be ≤ adapter `height`.

### Global

- **totalHeight** – Total height of the assembly (mm). Must be ≥ `adapter1.height + adapter2.height`. The gap between the two washers is filled by a hollow cone.
- **coneFromCollar** – Optional boolean, default `false`.
  - `false`: Cone connects at the washer outer radius (collars extend past the cone).
  - `true`: Cone connects at the collar outer radius (if collars exist).
- **tolerance** – Optional number (mm), default `0`. Adds to all **outer** dimensions and subtracts from all **inner** dimensions (e.g. for 3D-print fit). Must be ≥ 0; if too large, inner radius can become ≤ 0 and generation will throw.

## Dimension rules

- Units: mm.
- `totalHeight` ≥ `adapter1.height + adapter2.height`.
- In **inner** mode, `thickness` must be &lt; `radius`.
- Collar: `collar.height` ≤ adapter `height`; collar only valid for **inner** mode.
- **tolerance**: Applied as outer + tolerance, inner − tolerance; keep tolerance small enough that inner radius stays positive.

## Generation logic

1. **Two washers** – Each is an annulus (disc with hole) from `radius`, `mode`, `thickness`, `height`. Optional collars (inner mode only) extend the outer radius at the end that meets the cone.
2. **Placement** – Washer 1 at one end, washer 2 at the other; gap = `totalHeight - (adapter1.height + adapter2.height)`.
3. **Hollow cone** – A hollow frustum connects the two washers. Outer and inner cone radii follow the washer (and optionally collar) dimensions according to `coneFromCollar`. Result is one hollow, thick-walled adapter.

## Example files

In `examples/`:

| File | Description |
|------|-------------|
| `test.json` | Simple adapter, no collars |
| `test.tolerance.json` | Same as test.json with `tolerance: 0.2` (outer +0.2 mm, inner −0.2 mm) |
| `test.collar.json` | Adapter with collar on adapter1 |
| `test.collar.angled.json` | Adapter with collar |
| `test.coneFromCollar.false.json` | Collars; cone at washer radius (default) |
| `test.coneFromCollar.true.json` | Collars; cone at collar outer radius |

### Brand adapters (SETUP.md common vac → tool)

Configs for the most common vac↔tool pairs (strict / 0.1 mm / 0.2 mm tolerance, with or without 5 mm collar):

- **JSON** → `examples/brands/{strict,0.1mm,0.2mm}/` (e.g. `adapter_35_inner_27_outer_tolerance_0_nocollar.json`)
- **STL** → `output/brands/{strict,0.1mm,0.2mm}/` (generated on demand)

Generate brand JSON (and optionally STL):

```bash
npm run generate-brands              # write JSON to examples/brands/
npm run generate-brands -- --stl     # also write STL to output/brands/
```

## License

Use as-is for personal or commercial use.
