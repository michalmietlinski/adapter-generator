import modeling from "@jscad/modeling";
import stlSerializer from "@jscad/stl-serializer";

const { booleans, hulls, primitives } = modeling;
const { subtract, union } = booleans;
const { hull } = hulls;
const { cylinder } = primitives;
const { serialize } = stlSerializer;

const MODE_INNER = "inner";
const MODE_OUTER = "outer";

const DEFAULT_SEGMENTS = 128;

function toFiniteNumber(value, label) {
  const num = Number(value);
  if (!Number.isFinite(num)) {
    throw new Error(`${label} must be a finite number.`);
  }
  return num;
}

function normalizeMode(value, label) {
  const mode = String(value || "").toLowerCase();
  if (mode !== MODE_INNER && mode !== MODE_OUTER) {
    throw new Error(`${label} must be "${MODE_INNER}" or "${MODE_OUTER}".`);
  }
  return mode;
}

function normalizeCollar(value, label) {
  if (value === false || value == null) {
    return false;
  }
  if (typeof value !== "object" || value == null) {
    throw new Error(`${label} must be false or an object with radius and height.`);
  }
  const radius = toFiniteNumber(value.radius, `${label}.radius`);
  const height = toFiniteNumber(value.height, `${label}.height`);
  if (radius <= 0) {
    throw new Error(`${label}.radius must be > 0.`);
  }
  if (height <= 0) {
    throw new Error(`${label}.height must be > 0.`);
  }
  return { radius, height };
}

function validateAdapterParams(rawParams) {
  const adapter1 = rawParams?.adapter1;
  const adapter2 = rawParams?.adapter2;

  if (!adapter1 || !adapter2) {
    throw new Error("adapter1 and adapter2 are required.");
  }

  const adapter1Radius = toFiniteNumber(adapter1.radius, "adapter1.radius");
  const adapter1Mode = normalizeMode(adapter1.mode, "adapter1.mode");
  const adapter1Height = toFiniteNumber(adapter1.height, "adapter1.height");
  const adapter1Thickness = toFiniteNumber(adapter1.thickness, "adapter1.thickness");
  const adapter1Collar = normalizeCollar(adapter1.collar, "adapter1.collar");

  const adapter2Radius = toFiniteNumber(adapter2.radius, "adapter2.radius");
  const adapter2Mode = normalizeMode(adapter2.mode, "adapter2.mode");
  const adapter2Height = toFiniteNumber(adapter2.height, "adapter2.height");
  const adapter2Thickness = toFiniteNumber(adapter2.thickness, "adapter2.thickness");
  const adapter2Collar = normalizeCollar(adapter2.collar, "adapter2.collar");

  const totalHeight = toFiniteNumber(rawParams?.totalHeight, "totalHeight");
  
  // Validate coneFromCollar parameter
  let coneFromCollar = rawParams?.coneFromCollar;
  if (coneFromCollar == null) {
    coneFromCollar = false;
  } else if (typeof coneFromCollar !== "boolean") {
    throw new Error("coneFromCollar must be a boolean (true or false).");
  }

  // Optional tolerance: add to outer, subtract from inner (mm)
  let tolerance = rawParams?.tolerance;
  if (tolerance == null) {
    tolerance = 0;
  } else {
    tolerance = toFiniteNumber(tolerance, "tolerance");
    if (tolerance < 0) {
      throw new Error("tolerance must be >= 0.");
    }
  }

  // Validation
  if (adapter1Radius <= 0) {
    throw new Error("adapter1.radius must be > 0.");
  }
  if (adapter1Height <= 0) {
    throw new Error("adapter1.height must be > 0.");
  }
  if (adapter1Thickness <= 0) {
    throw new Error("adapter1.thickness must be > 0.");
  }
  if (adapter1Mode === MODE_INNER && adapter1Thickness >= adapter1Radius) {
    throw new Error("adapter1.thickness must be < adapter1.radius when mode is 'inner'.");
  }

  if (adapter2Radius <= 0) {
    throw new Error("adapter2.radius must be > 0.");
  }
  if (adapter2Height <= 0) {
    throw new Error("adapter2.height must be > 0.");
  }
  if (adapter2Thickness <= 0) {
    throw new Error("adapter2.thickness must be > 0.");
  }
  if (adapter2Mode === MODE_INNER && adapter2Thickness >= adapter2Radius) {
    throw new Error("adapter2.thickness must be < adapter2.radius when mode is 'inner'.");
  }

  if (totalHeight < adapter1Height + adapter2Height) {
    throw new Error(`totalHeight (${totalHeight}) must be >= adapter1.height (${adapter1Height}) + adapter2.height (${adapter2Height}).`);
  }

  // Collar validation
  if (adapter1Collar && adapter1Mode !== MODE_INNER) {
    throw new Error("adapter1.collar is only applicable when adapter1.mode is 'inner'.");
  }
  if (adapter1Collar && adapter1Collar.height > adapter1Height) {
    throw new Error(`adapter1.collar.height (${adapter1Collar.height}) must be <= adapter1.height (${adapter1Height}).`);
  }

  if (adapter2Collar && adapter2Mode !== MODE_INNER) {
    throw new Error("adapter2.collar is only applicable when adapter2.mode is 'inner'.");
  }
  if (adapter2Collar && adapter2Collar.height > adapter2Height) {
    throw new Error(`adapter2.collar.height (${adapter2Collar.height}) must be <= adapter2.height (${adapter2Height}).`);
  }

  return {
    adapter1: {
      radius: adapter1Radius,
      mode: adapter1Mode,
      height: adapter1Height,
      thickness: adapter1Thickness,
      collar: adapter1Collar
    },
    adapter2: {
      radius: adapter2Radius,
      mode: adapter2Mode,
      height: adapter2Height,
      thickness: adapter2Thickness,
      collar: adapter2Collar
    },
    totalHeight,
    coneFromCollar,
    tolerance
  };
}

function calculateWasherRadii(radius, mode, thickness) {
  if (mode === MODE_INNER) {
    return {
      outerRadius: radius,
      innerRadius: radius - thickness
    };
  }
  // MODE_OUTER
  return {
    innerRadius: radius,
    outerRadius: radius + thickness
  };
}

function buildWasher(outerRadius, innerRadius, height, zCenter) {
  const outer = cylinder({
    radius: outerRadius,
    height,
    segments: DEFAULT_SEGMENTS,
    center: [0, 0, zCenter]
  });
  if (innerRadius > 0) {
    const inner = cylinder({
      radius: innerRadius,
      height: height + 0.1,
      segments: DEFAULT_SEGMENTS,
      center: [0, 0, zCenter]
    });
    return subtract(outer, inner);
  }
  return outer;
}

function buildCollar(outerRadius, collarRadius, height, zCenter) {
  const collar = cylinder({
    radius: collarRadius,
    height,
    segments: DEFAULT_SEGMENTS,
    center: [0, 0, zCenter]
  });
  if (outerRadius > 0) {
    const inner = cylinder({
      radius: outerRadius,
      height: height + 0.1,
      segments: DEFAULT_SEGMENTS,
      center: [0, 0, zCenter]
    });
    return subtract(collar, inner);
  }
  return collar;
}

function buildHollowFrustum(bottomOuterR, bottomInnerR, topOuterR, topInnerR, height, zBottom) {
  const zTop = zBottom + height;
  const eps = Math.min(0.05, height / 3);

  // Create outer frustum using hull
  const outerBottom = cylinder({
    radius: bottomOuterR,
    height: eps,
    segments: DEFAULT_SEGMENTS,
    center: [0, 0, zBottom + eps / 2]
  });
  const outerTop = cylinder({
    radius: topOuterR,
    height: eps,
    segments: DEFAULT_SEGMENTS,
    center: [0, 0, zTop - eps / 2]
  });
  const outerFrustum = hull(outerBottom, outerTop);

  // Create inner void frustum using hull
  const innerBottom = cylinder({
    radius: bottomInnerR,
    height: eps,
    segments: DEFAULT_SEGMENTS,
    center: [0, 0, zBottom + eps / 2]
  });
  const innerTop = cylinder({
    radius: topInnerR,
    height: eps,
    segments: DEFAULT_SEGMENTS,
    center: [0, 0, zTop - eps / 2]
  });
  const innerFrustum = hull(innerBottom, innerTop);

  // Subtract inner from outer to create hollow frustum
  return subtract(outerFrustum, innerFrustum);
}

export function buildAdapterGeometry(rawParams) {
  const validated = validateAdapterParams(rawParams);

  const { adapter1, adapter2, totalHeight, coneFromCollar, tolerance } = validated;

  // Calculate radii for both adapters (nominal)
  const radii1 = calculateWasherRadii(adapter1.radius, adapter1.mode, adapter1.thickness);
  const radii2 = calculateWasherRadii(adapter2.radius, adapter2.mode, adapter2.thickness);

  // Apply tolerance: add to outer, subtract from inner
  radii1.outerRadius += tolerance;
  radii1.innerRadius -= tolerance;
  radii2.outerRadius += tolerance;
  radii2.innerRadius -= tolerance;

  if (radii1.innerRadius <= 0) {
    throw new Error(`tolerance too large: adapter1 inner radius would be <= 0 (inner = ${adapter1.radius - adapter1.thickness} - ${tolerance}).`);
  }
  if (radii2.innerRadius <= 0) {
    const nominalInner = adapter2.mode === MODE_INNER ? adapter2.radius - adapter2.thickness : adapter2.radius;
    throw new Error(`tolerance too large: adapter2 inner radius would be <= 0 (inner = ${nominalInner} - ${tolerance}).`);
  }
  if (radii1.innerRadius >= radii1.outerRadius || radii2.innerRadius >= radii2.outerRadius) {
    throw new Error("tolerance too large: inner radius would be >= outer radius.");
  }

  // Calculate positions
  const gap = totalHeight - adapter1.height - adapter2.height;
  const z1Bottom = 0;
  const z1Top = adapter1.height;
  const z1Center = adapter1.height / 2;
  const z2Bottom = adapter1.height + gap;
  const z2Top = totalHeight;
  const z2Center = (z2Bottom + z2Top) / 2;

  // Build washer 1
  let washer1 = buildWasher(radii1.outerRadius, radii1.innerRadius, adapter1.height, z1Center);

  // Add collar to adapter1 if applicable
  // Collar extends past the strict outer radius - the extra part "goes in" for better fit
  // Inner radius (hole) remains strict at radii1.innerRadius
  if (adapter1.collar && adapter1.mode === MODE_INNER) {
    const collarZ = z1Top - adapter1.collar.height / 2;
    // Collar extends from strict outerRadius to collar.radius (the extension "goes in"); apply tolerance to collar outer
    const collarOuterR = adapter1.collar.radius + tolerance;
    const collar = buildCollar(radii1.outerRadius, collarOuterR, adapter1.collar.height, collarZ);
    washer1 = union(washer1, collar);
  }

  // Build washer 2
  let washer2 = buildWasher(radii2.outerRadius, radii2.innerRadius, adapter2.height, z2Center);

  // Add collar to adapter2 if applicable
  // Collar extends past the strict outer radius - the extra part "goes in" for better fit
  // Inner radius (hole) remains strict at radii2.innerRadius
  if (adapter2.collar && adapter2.mode === MODE_INNER) {
    const collarZ = z2Bottom + adapter2.collar.height / 2;
    // Collar extends from strict outerRadius to collar.radius (the extension "goes in"); apply tolerance to collar outer
    const collarOuterR = adapter2.collar.radius + tolerance;
    const collar = buildCollar(radii2.outerRadius, collarOuterR, adapter2.collar.height, collarZ);
    washer2 = union(washer2, collar);
  }

  // Build connecting hollow frustum
  // Determine connection radii based on coneFromCollar setting (all radii already include tolerance)
  let connect1OuterR = radii1.outerRadius;
  let connect2OuterR = radii2.outerRadius;

  if (coneFromCollar) {
    // If coneFromCollar is enabled, use collar outer radius if collar exists (with tolerance)
    if (adapter1.collar && adapter1.mode === MODE_INNER) {
      connect1OuterR = adapter1.collar.radius + tolerance;
    }
    if (adapter2.collar && adapter2.mode === MODE_INNER) {
      connect2OuterR = adapter2.collar.radius + tolerance;
    }
  }
  
  const connect1InnerR = radii1.innerRadius;
  const connect2InnerR = radii2.innerRadius;

  const frustum = buildHollowFrustum(
    connect1OuterR,
    connect1InnerR,
    connect2OuterR,
    connect2InnerR,
    gap,
    z1Top
  );

  // Combine all parts
  const geometry = union(washer1, washer2, frustum);

  return {
    geometry,
    meta: {
      adapter1: {
        radius: adapter1.radius,
        mode: adapter1.mode,
        height: adapter1.height,
        thickness: adapter1.thickness
      },
      adapter2: {
        radius: adapter2.radius,
        mode: adapter2.mode,
        height: adapter2.height,
        thickness: adapter2.thickness
      },
      totalHeight,
      coneFromCollar,
      tolerance
    }
  };
}

export function buildAdapterStl(params, options = {}) {
  const { geometry, meta } = buildAdapterGeometry(params);
  const name = options.name || "adapter";
  const stl = serialize({}, geometry);
  return { stl, meta };
}
