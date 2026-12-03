/** Catalogue and health tools return metadata only — never answer content. */
function isRecord(v) {
    return typeof v === "object" && v !== null && !Array.isArray(v);
}
const PRODUCT_KEYS = [
    "path",
    "price_usdc",
    "price_units",
    "list_price_usdc",
    "list_price_units",
    "inputs",
    "summary",
    "status",
    "disclaimer",
];
function pickProduct(item) {
    const out = {};
    for (const key of PRODUCT_KEYS) {
        if (item[key] !== undefined)
            out[key] = item[key];
    }
    return out;
}
function mapProducts(value) {
    const out = {};
    if (!isRecord(value))
        return out;
    for (const [id, item] of Object.entries(value)) {
        if (isRecord(item))
            out[id] = pickProduct(item);
    }
    return out;
}
/**
 * Prices, product paths, payTo and the pool universe. Strips patterns,
 * example answers, credits, campaigns and any leftover answer-shaped fields.
 */
export function catalogueMetadata(raw) {
    const cat = isRecord(raw) ? raw : {};
    const migrate = isRecord(cat.migrate) ? pickProduct(cat.migrate) : undefined;
    const preflight = isRecord(cat.preflight)
        ? {
            path: cat.preflight.path,
            price_usdc: cat.preflight.price_usdc,
            price_units: cat.preflight.price_units,
            list_price_usdc: cat.preflight.list_price_usdc,
            credits_gc: cat.preflight.credits_gc,
            access: cat.preflight.access,
        }
        : undefined;
    const pools = Array.isArray(cat.pools)
        ? cat.pools
            .filter(isRecord)
            .map((p) => ({
            pair: p.pair,
            tick_spacing: p.tick_spacing,
            pool: p.pool,
        }))
        : [];
    return {
        service: cat.service,
        catalogue_version: cat.catalogue_version,
        network: cat.network,
        asset: cat.asset,
        asset_address: cat.asset_address,
        pay_to: cat.pay_to,
        pay_to_name: cat.pay_to_name,
        payments_enabled: cat.payments_enabled,
        products: mapProducts(cat.products),
        analytics: mapProducts(isRecord(cat.analytics) ? cat.analytics.products : undefined),
        migrate,
        preflight,
        pools,
        pool_count: pools.length,
        disclaimer: "Data, not advice. Catalogue and health metadata only; answers require a paid tool.",
    };
}
/** Freshness flag only. Drops any dataset or coverage payload. */
export function healthMetadata(raw) {
    const body = isRecord(raw) ? raw : {};
    const out = {};
    if (typeof body.ok === "boolean")
        out.ok = body.ok;
    if (typeof body.status === "string")
        out.status = body.status;
    else if (body.ok === true)
        out.status = "ok";
    else if (body.ok === false)
        out.status = "stale";
    return out;
}
