import { CLIENT_TAG, PACKAGE_VERSION } from "./version.js";
export { CLIENT_TAG, PACKAGE_VERSION };
export declare const DEFAULT_BASE_URL = "https://aeroacepilot.xyz";
export declare const USER_AGENT = "Mozilla/5.0 (compatible; AcePilotMCP/0.1.0; +https://aeroacepilot.xyz)";
export declare const USDC_DECIMALS = 6;
export declare const DEFAULT_MAX_SPEND_USDC = 0.15;
export type PaymentAccept = {
    scheme?: string;
    network?: string;
    amount: string;
    amount_usdc: string;
    asset?: string;
    payTo?: string;
    maxTimeoutSeconds?: number;
};
export type PaymentRequiredResult = {
    status: 402;
    payment_required: true;
    charged: false;
    x402Version?: number;
    error?: string;
    detail?: string;
    resource?: {
        url?: string;
        description?: string;
        serviceName?: string;
    };
    accepts: PaymentAccept[];
    message?: string;
};
export type CallResult = PaymentRequiredResult | {
    status: number;
    charged: false;
    stale?: boolean;
    body: unknown;
} | {
    status: number;
    charged: true;
    body: unknown;
    payment_response?: unknown;
};
export declare function atomicToUsdc(amount: string): string;
export declare function usdcToAtomic(usdc: number): bigint;
export declare class SpendCap {
    readonly limitAtomic: bigint;
    spentAtomic: bigint;
    constructor(limitUsdc: number);
    assertCanSpend(amountAtomic: bigint): void;
    record(amountAtomic: bigint): void;
}
export type BuyerConfig = {
    baseUrl: string;
    privateKey?: `0x${string}`;
    maxSpendUsdc: number;
};
export declare function loadBuyerConfig(env?: NodeJS.ProcessEnv): BuyerConfig;
export declare function jsonHeaders(): Record<string, string>;
export declare function extractPaymentRequired(res: Response, body: unknown): PaymentRequiredResult;
export declare function buildUrl(baseUrl: string, path: string, query: Record<string, unknown> | undefined): string;
export declare class AcePilotClient {
    readonly config: BuyerConfig;
    readonly cap: SpendCap;
    private readonly paidFetch?;
    constructor(config: BuyerConfig);
    getJson(path: string): Promise<{
        status: number;
        body: unknown;
    }>;
    call(path: string, query?: Record<string, unknown>): Promise<CallResult>;
}
