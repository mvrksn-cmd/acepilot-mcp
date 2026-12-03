import { z } from "zod";
const SKIP_PATH_PREFIXES = ["/v1/credits", "/v1/archive"];
const SKIP_PATHS = new Set(["/catalogue.json", "/health"]);
const MAX_ENUM = 16;
function isRecord(v) {
    return typeof v === "object" && v !== null && !Array.isArray(v);
}
function priceOf(item) {
    const v = item.price_usdc ?? item.list_price_usdc;
    if (typeof v === "string" && v.trim())
        return v;
    if (typeof v === "number" && Number.isFinite(v))
        return String(v);
    if (typeof item.price_units === "number")
        return atomicGuess(item.price_units);
    return "";
}
function atomicGuess(units) {
    const n = units / 1_000_000;
    return Number.isInteger(n) ? String(n) : String(n);
}
function isFreePrice(price) {
    const t = price.trim();
    return t === "" || t === "0" || t === "0.0" || t === "0.00" || t === "0.000";
}
function skipPath(path) {
    if (SKIP_PATHS.has(path))
        return true;
    return SKIP_PATH_PREFIXES.some((p) => path === p || path.startsWith(`${p}/`));
}
function toolNameFrom(idOrPath, path) {
    const fromId = idOrPath
        .replace(/[^a-zA-Z0-9_-]/g, "_")
        .replace(/_+/g, "_")
        .replace(/^_|_$/g, "");
    if (fromId && fromId !== "path")
        return fromId;
    return path
        .replace(/^\/v1\//, "")
        .replace(/^\//, "")
        .replace(/\.json$/, "")
        .replace(/[/-]/g, "_");
}
function collectProductEntries(catalogue) {
    const out = [];
    if (isRecord(catalogue.preflight) && typeof catalogue.preflight.path === "string") {
        out.push({ id: "check", item: catalogue.preflight });
    }
    if (isRecord(catalogue.products)) {
        for (const [id, item] of Object.entries(catalogue.products)) {
            if (isRecord(item))
                out.push({ id, item });
        }
    }
    const analytics = isRecord(catalogue.analytics) ? catalogue.analytics.products : undefined;
    if (isRecord(analytics)) {
        for (const [id, item] of Object.entries(analytics)) {
            if (isRecord(item))
                out.push({ id, item });
        }
    }
    if (isRecord(catalogue.migrate) && typeof catalogue.migrate.path === "string") {
        out.push({ id: "migrate", item: catalogue.migrate });
    }
    return out;
}
function openApiGet(openapi, path) {
    const paths = isRecord(openapi.paths) ? openapi.paths : undefined;
    if (!paths || !isRecord(paths[path]))
        return undefined;
    const op = paths[path];
    return isRecord(op.get) ? op.get : undefined;
}
function queryParamsOf(get) {
    if (!get || !Array.isArray(get.parameters))
        return [];
    const params = [];
    for (const raw of get.parameters) {
        if (!isRecord(raw))
            continue;
        if (raw.in && raw.in !== "query")
            continue;
        if (typeof raw.name !== "string")
            continue;
        params.push({
            name: raw.name,
            in: "query",
            required: raw.required === true,
            description: typeof raw.description === "string" ? raw.description : undefined,
            schema: isRecord(raw.schema)
                ? {
                    type: typeof raw.schema.type === "string" ? raw.schema.type : undefined,
                    enum: Array.isArray(raw.schema.enum) ? raw.schema.enum : undefined,
                    pattern: typeof raw.schema.pattern === "string" ? raw.schema.pattern : undefined,
                    default: raw.schema.default,
                    minimum: typeof raw.schema.minimum === "number" ? raw.schema.minimum : undefined,
                    maximum: typeof raw.schema.maximum === "number" ? raw.schema.maximum : undefined,
                }
                : undefined,
        });
    }
    return params;
}
function summaryOf(item, get, fallback) {
    if (typeof item.summary === "string" && item.summary.trim())
        return item.summary.trim();
    if (get && typeof get.summary === "string" && get.summary.trim())
        return get.summary.trim();
    return fallback;
}
function priceFrom402(get) {
    const desc = isRecord(get?.responses)
        ? isRecord(get.responses["402"])
            ? String(get.responses["402"].description ?? "")
            : ""
        : "";
    const m = desc.match(/([0-9]+(?:\.[0-9]+)?(?:\s*\+\s*[0-9.]+(?:\s*\*\s*\w+)?)*)\s*USDC/i);
    return m ? m[1].replace(/\s+/g, " ") : "";
}
export function paidRoutesFrom(catalogue, openapi) {
    const cat = isRecord(catalogue) ? catalogue : {};
    const oa = isRecord(openapi) ? openapi : {};
    const routes = [];
    const seenPaths = new Set();
    const seenNames = new Set();
    const add = (route) => {
        if (skipPath(route.path) || isFreePrice(route.priceUsdc))
            return;
        if (seenPaths.has(route.path) || seenNames.has(route.name))
            return;
        seenPaths.add(route.path);
        seenNames.add(route.name);
        routes.push(route);
    };
    for (const { id, item } of collectProductEntries(cat)) {
        const path = typeof item.path === "string" ? item.path : "";
        if (!path)
            continue;
        const get = openApiGet(oa, path);
        const price = priceOf(item) || priceFrom402(get) || "see 402";
        add({
            name: toolNameFrom(id, path),
            path,
            priceUsdc: price,
            summary: summaryOf(item, get, `AcePilot ${id}`),
            queryParams: queryParamsOf(get),
        });
    }
    const paths = isRecord(oa.paths) ? oa.paths : {};
    for (const [path, ops] of Object.entries(paths)) {
        if (!isRecord(ops) || !isRecord(ops.get))
            continue;
        const get = ops.get;
        if (!isRecord(get.responses) || !isRecord(get.responses["402"]))
            continue;
        const price = priceFrom402(get) || "see 402";
        add({
            name: toolNameFrom(path, path),
            path,
            priceUsdc: price,
            summary: summaryOf({}, get, `AcePilot ${path}`),
            queryParams: queryParamsOf(get),
        });
    }
    routes.sort((a, b) => a.name.localeCompare(b.name));
    return routes;
}
export function toolDescription(route) {
    const summary = route.summary.replace(/\s+/g, " ").trim();
    return `${summary} Price: ${route.priceUsdc} USDC (x402 exact on Base). Data, not advice.`;
}
export function inputSchemaFor(params) {
    const shape = {};
    for (const param of params) {
        shape[param.name] = schemaForParam(param);
    }
    return z.object(shape);
}
function schemaForParam(param) {
    const schema = param.schema ?? {};
    const type = schema.type;
    const enumValues = Array.isArray(schema.enum) ? schema.enum : undefined;
    const smallEnum = enumValues && enumValues.length > 0 && enumValues.length <= MAX_ENUM;
    let field;
    if (smallEnum && enumValues.every((v) => typeof v === "string")) {
        const values = enumValues;
        field =
            values.length === 1
                ? z.literal(values[0])
                : z.enum(values);
    }
    else {
        // Query strings are sent as text; agents often pass numbers for windows and ticks.
        field = z.union([z.string(), z.number()]);
    }
    const notes = [];
    if (param.description)
        notes.push(param.description);
    if (smallEnum)
        notes.push(`allowed: ${enumValues.join(", ")}`);
    else if (enumValues && enumValues.length > MAX_ENUM)
        notes.push("value from /catalogue.json");
    if (schema.pattern && !smallEnum)
        notes.push(`pattern ${schema.pattern}`);
    if (notes.length)
        field = field.describe(notes.join(" "));
    if (!param.required) {
        field = field.optional();
        if (schema.default !== undefined) {
            field = field.default(schema.default);
        }
    }
    return field;
}
