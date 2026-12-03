/** Catalogue and health tools return metadata only — never answer content. */
type Json = Record<string, unknown>;
/**
 * Prices, product paths, payTo and the pool universe. Strips patterns,
 * example answers, credits, campaigns and any leftover answer-shaped fields.
 */
export declare function catalogueMetadata(raw: unknown): Json;
/** Freshness flag only. Drops any dataset or coverage payload. */
export declare function healthMetadata(raw: unknown): {
    ok?: boolean;
    status?: string;
};
export {};
