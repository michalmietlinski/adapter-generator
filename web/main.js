// Minimal, dependency-free browser generator.
// This is a simplified geometry: single hollow frustum + short cylindrical ends.

function toFiniteNumber(value, label) {
  const num = Number(value);
  if (!Number.isFinite(num)) {
    throw new Error(`${label} must be a finite number.`);
  }
  return num;
}

function setStatus(message, isError = false) {
  const body = document.querySelector("#status .status-body");
  if (!body) return;
  body.textContent = message;
  body.style.color = isError ? "crimson" : "";
}

function downloadTextFile(filename, content) {
  const blob = new Blob([content], { type: "text/plain" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function buildAdapterStlBrowser(params, options = {}) {
  const name = options.name || "adapter";

  const adapter1 = params.adapter1;
  const adapter2 = params.adapter2;
  const totalHeight = params.totalHeight;
  const tolerance = params.tolerance || 0;

  // Compute inner / outer radii similar to core logic
  function washerRadii(radius, mode, thickness) {
    if (mode === "inner") {
      return { outer: radius, inner: radius - thickness };
    }
    return { inner: radius, outer: radius + thickness };
  }

  const r1 = washerRadii(adapter1.radius, adapter1.mode, adapter1.thickness);
  const r2 = washerRadii(adapter2.radius, adapter2.mode, adapter2.thickness);

  let outer1 = r1.outer + tolerance;
  let inner1 = r1.inner - tolerance;
  let outer2 = r2.outer + tolerance;
  let inner2 = r2.inner - tolerance;

  if (inner1 <= 0 || inner2 <= 0 || inner1 >= outer1 || inner2 >= outer2) {
    throw new Error("tolerance too large: inner radius invalid.");
  }

  const h1 = adapter1.height;
  const h2 = adapter2.height;
  const gap = totalHeight - h1 - h2;
  if (gap <= 0) {
    throw new Error("totalHeight must be greater than sum of section heights.");
  }

  const segments = 64;
  const triangles = [];

  function addTri(p1, p2, p3) {
    triangles.push([p1, p2, p3]);
  }

  function ring(radius, z) {
    const pts = [];
    for (let i = 0; i < segments; i++) {
      const a = (2 * Math.PI * i) / segments;
      pts.push([radius * Math.cos(a), radius * Math.sin(a), z]);
    }
    return pts;
  }

  // Outer frustum from end of adapter1 to start of adapter2
  const z1Top = h1;
  const z2Bottom = h1 + gap;
  const outerRingBottom = ring(outer1, z1Top);
  const outerRingTop = ring(outer2, z2Bottom);

  for (let i = 0; i < segments; i++) {
    const j = (i + 1) % segments;
    const a = outerRingBottom[i];
    const b = outerRingBottom[j];
    const c = outerRingTop[i];
    const d = outerRingTop[j];
    // two triangles: a-b-c, b-d-c
    addTri(a, b, c);
    addTri(b, d, c);
  }

  // Inner frustum (hollow) - subtractive; we flip winding
  const innerRingBottom = ring(inner1, z1Top);
  const innerRingTop = ring(inner2, z2Bottom);
  for (let i = 0; i < segments; i++) {
    const j = (i + 1) % segments;
    const a = innerRingBottom[i];
    const b = innerRingBottom[j];
    const c = innerRingTop[i];
    const d = innerRingTop[j];
    // inner surface: reverse orientation
    addTri(c, b, a);
    addTri(c, d, b);
  }

  // Simple hollow cylindrical sections at both ends
  const z0 = 0;
  const z1 = h1;
  const z3 = totalHeight;

  function addHollowCylinderShell(outerR, innerR, zStart, zEnd) {
    const ringBottomOuter = ring(outerR, zStart);
    const ringTopOuter = ring(outerR, zEnd);
    const ringBottomInner = ring(innerR, zStart);
    const ringTopInner = ring(innerR, zEnd);
    // Outer shell
    for (let i = 0; i < segments; i++) {
      const j = (i + 1) % segments;
      const a = ringBottomOuter[i];
      const b = ringBottomOuter[j];
      const c = ringTopOuter[i];
      const d = ringTopOuter[j];
      addTri(a, b, c);
      addTri(b, d, c);
    }
    // Inner shell (reverse winding so it forms the inner boundary)
    for (let i = 0; i < segments; i++) {
      const j = (i + 1) % segments;
      const a = ringBottomInner[i];
      const b = ringBottomInner[j];
      const c = ringTopInner[i];
      const d = ringTopInner[j];
      addTri(c, b, a);
      addTri(c, d, b);
    }
  }

  // End rings at zStart / zEnd to close wall thickness (keep central hole open)
  function addEndRing(outerR, innerR, z, outwardUp) {
    const ringOuter = ring(outerR, z);
    const ringInner = ring(innerR, z);
    for (let i = 0; i < segments; i++) {
      const j = (i + 1) % segments;
      const o1 = ringOuter[i];
      const o2 = ringOuter[j];
      const i1 = ringInner[i];
      const i2 = ringInner[j];
      // Two triangles forming the annulus; flip order based on outward direction
      if (outwardUp) {
        addTri(o1, i1, o2);
        addTri(o2, i1, i2);
      } else {
        addTri(o1, o2, i1);
        addTri(o2, i2, i1);
      }
    }
  }

  // Vac side outer shell
  addHollowCylinderShell(outer1, inner1, z0, z1);
  // Bottom end ring (z0) – outward normal roughly -Z
  addEndRing(outer1, inner1, z0, false);
  // Tool side outer shell
  addHollowCylinderShell(outer2, inner2, z2Bottom, z3);
  // Top end ring (z3) – outward normal roughly +Z
  addEndRing(outer2, inner2, z3, true);

  // Build ASCII STL
  function triNormal([a, b, c]) {
    const ux = b[0] - a[0];
    const uy = b[1] - a[1];
    const uz = b[2] - a[2];
    const vx = c[0] - a[0];
    const vy = c[1] - a[1];
    const vz = c[2] - a[2];
    const nx = uy * vz - uz * vy;
    const ny = uz * vx - ux * vz;
    const nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz) || 1;
    return [nx / len, ny / len, nz / len];
  }

  let out = "";
  out += `solid ${name}\n`;
  for (const tri of triangles) {
    const n = triNormal(tri);
    out += `  facet normal ${n[0]} ${n[1]} ${n[2]}\n`;
    out += "    outer loop\n";
    for (const p of tri) {
      out += `      vertex ${p[0]} ${p[1]} ${p[2]}\n`;
    }
    out += "    endloop\n";
    out += "  endfacet\n";
  }
  out += `endsolid ${name}\n`;
  return out;
}

function handleSubmit(event) {
  event.preventDefault();
  try {
    const vacDiam = toFiniteNumber(document.querySelector("#vacDiam").value, "Vac diameter");
    const toolDiam = toFiniteNumber(document.querySelector("#toolDiam").value, "Tool diameter");
    const sectionHeight = toFiniteNumber(document.querySelector("#sectionHeight").value, "Height per end");
    const thickness = toFiniteNumber(document.querySelector("#thickness").value, "Wall thickness");
    const tolerance = toFiniteNumber(document.querySelector("#tolerance").value, "Tolerance");
    const vacMode = document.querySelector("#vacMode").value;
    const toolMode = document.querySelector("#toolMode").value;
    const vacCollarRadius = Number(document.querySelector("#vacCollarRadius").value || 0);
    const vacCollarHeight = Number(document.querySelector("#vacCollarHeight").value || 0);
    const totalHeightInput = Number(document.querySelector("#totalHeight").value || 0);
    const coneFromCollar = document.querySelector("#coneFromCollar").checked;

    if (vacDiam <= 0 || toolDiam <= 0) {
      throw new Error("Diameters must be > 0.");
    }
    if (sectionHeight <= 0) {
      throw new Error("Height per end must be > 0.");
    }
    if (thickness <= 0) {
      throw new Error("Wall thickness must be > 0.");
    }
    if (tolerance < 0) {
      throw new Error("Tolerance must be >= 0.");
    }

    const adapter1 = {
      radius: vacDiam / 2,
      mode: vacMode,
      height: sectionHeight,
      thickness,
    };
    if (vacCollarRadius > 0 && vacCollarHeight > 0 && vacMode === "inner") {
      adapter1.collar = {
        radius: vacCollarRadius,
        height: vacCollarHeight,
      };
    } else {
      adapter1.collar = false;
    }

    const adapter2 = {
      radius: toolDiam / 2,
      mode: toolMode,
      height: sectionHeight,
      thickness,
      collar: false,
    };

    const autoHeight = 80 + 2 * Math.abs(vacDiam - toolDiam);
    const totalHeight = totalHeightInput > 0 ? totalHeightInput : autoHeight;

    const params = {
      adapter1,
      adapter2,
      totalHeight,
      coneFromCollar,
      tolerance,
    };

    const tStr = tolerance === 0 ? "0" : String(tolerance).replace(".", "_");
    const collarStr = adapter1.collar && adapter1.collar.height > 0 ? "collar" : "nocollar";
    const name = `adapter_${vacDiam}_inner_${toolDiam}_outer_tolerance_${tStr}_${collarStr}`;

    const stl = buildAdapterStlBrowser(params, { name });
    downloadTextFile(`${name}.stl`, stl);

    setStatus(
      [
        `Generated: ${name}.stl`,
        "",
        `Vac:   ${vacDiam} mm (${vacMode})`,
        `Tool:  ${toolDiam} mm (${toolMode})`,
        `Height per end: ${sectionHeight} mm`,
        `Total height:   ${totalHeight} mm`,
        `Thickness:      ${thickness} mm`,
        `Tolerance:      ${tolerance} mm`,
      ].join("\n"),
      false
    );
  } catch (err) {
    setStatus(err.message || String(err), true);
  }
}

window.addEventListener("DOMContentLoaded", () => {
  const form = document.getElementById("adapter-form");
  if (form) {
    form.addEventListener("submit", handleSubmit);
  }
});

