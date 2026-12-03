import { wrapFetchWithPaymentFromConfig } from "@x402/fetch";
import { ExactEvmScheme } from "@x402/evm";
import { privateKeyToAccount } from "viem/accounts";
import { CLIENT_TAG, PACKAGE_VERSION } from "./version.js";
export { CLIENT_TAG, PACKAGE_VERSION };
export const DEFAULT_BASE_URL = "https://aeroacepilot.xyz";
export const USER_AGENT = `Mozilla/5.0 (compatible; AcePilotMCP/${PACKAGE_VERSION}; +https://aeroacepilot.xyz)`;
export const USDC_DECIMALS = 6;
export const DEFAULT_MAX_SPEND_USDC = 0.15;
export function atomicToUsdc(amount) {
    const raw = BigInt(amount);
    const neg = raw < 0n;
    const n = neg ? -raw : raw;
    const whole = n / 10n ** BigInt(USDC_DECIMALS);
    const frac = (n % 10n ** BigInt(USDC_DECIMALS))
        .toString()
        .padStart(USDC_DECIMALS, "0")
        .replace(/0+$/, "");
    const s = frac ? `${whole}.${frac}` : `${whole}`;
    return neg ? `-${s}` : s;
}
export function usdcToAtomic(usdc) {
    if (!Number.isFinite(usdc) || usdc < 0) {
        throw new Error("ACEPILOT_MAX_SPEND_USDC must be a non-negative number");
    }
    return BigInt(Math.round(usdc * 10 ** USDC_DECIMALS));
}
export class SpendCap {
    limitAtomic;
    spentAtomic = 0n;
    constructor(limitUsdc) {
        this.limitAtomic = usdcToAtomic(limitUsdc);
    }
    assertCanSpend(amountAtomic) {
        if (this.spentAtomic + amountAtomic > this.limitAtomic) {
            const err = new Error(`Payment of ${atomicToUsdc(amountAtomic.toString())} USDC would exceed ACEPILOT_MAX_SPEND_USDC (${atomicToUsdc(this.limitAtomic.toString())}); spent so far ${atomicToUsdc(this.spentAtomic.toString())}.`);
            err.name = "SESSION_SPEND_CAP";
            throw err;
        }
    }
    record(amountAtomic) {
        this.spentAtomic += amountAtomic;
    }
}
export function loadBuyerConfig(env = process.env) {
    const baseUrl = (env.ACEPILOT_BASE_URL || DEFAULT_BASE_URL).replace(/\/+$/, "");
    const rawKey = (env.ACEPILOT_PRIVATE_KEY || env.ACEPILOT_BUYER_PRIVATE_KEY)?.trim();
    let privateKey;
    if (rawKey) {
        if (!/^0x[0-9a-fA-F]{64}$/.test(rawKey)) {
            throw new Error("ACEPILOT_PRIVATE_KEY must be a 0x-prefixed 32-byte hex key");
        }
        privateKey = rawKey;
    }
    const maxRaw = env.ACEPILOT_MAX_SPEND_USDC;
    const maxSpendUsdc = maxRaw === undefined || maxRaw === ""
        ? DEFAULT_MAX_SPEND_USDC
        : Number(maxRaw);
    return { baseUrl, privateKey, maxSpendUsdc };
}
export function jsonHeaders() {
    return {
        "User-Agent": USER_AGENT,
        Accept: "application/json",
        "X-AcePilot-Client": CLIENT_TAG,
    };
}
async function readJson(res) {
    const text = await res.text();
    if (!text)
        return null;
    try {
        return JSON.parse(text);
    }
    catch {
        return text;
    }
}
function compactAccepts(raw) {
    if (!Array.isArray(raw))
        return [];
    return raw.map((item) => {
        const a = (item ?? {});
        const amount = String(a.amount ?? "");
        return {
            scheme: typeof a.scheme === "string" ? a.scheme : undefined,
            network: typeof a.network === "string" ? a.network : undefined,
            amount,
            amount_usdc: amount ? atomicToUsdc(amount) : "",
            asset: typeof a.asset === "string" ? a.asset : undefined,
            payTo: typeof a.payTo === "string" ? a.payTo : undefined,
            maxTimeoutSeconds: typeof a.maxTimeoutSeconds === "number" ? a.maxTimeoutSeconds : undefined,
        };
    });
}
export function extractPaymentRequired(res, body) {
    let raw = (body ?? {});
    if (!Array.isArray(raw.accepts)) {
        const hdr = res.headers.get("PAYMENT-REQUIRED") ?? res.headers.get("payment-required");
        if (hdr) {
            try {
                const decoded = Buffer.from(hdr, "base64").toString("utf8");
                raw = JSON.parse(decoded);
            }
            catch {
                try {
                    raw = JSON.parse(hdr);
                }
                catch {
                    raw = {};
                }
            }
        }
    }
    const resource = (raw.resource ?? {});
    return {
        status: 402,
        payment_required: true,
        charged: false,
        x402Version: typeof raw.x402Version === "number" ? raw.x402Version : undefined,
        error: typeof raw.error === "string" ? raw.error : undefined,
        resource: {
            url: typeof resource.url === "string" ? resource.url : undefined,
            description: typeof resource.description === "string" ? resource.description : undefined,
            serviceName: typeof resource.serviceName === "string" ? resource.serviceName : undefined,
        },
        accepts: compactAccepts(raw.accepts),
    };
}
export function buildUrl(baseUrl, path, query) {
    const url = new URL(path, `${baseUrl}/`);
    if (query) {
        for (const [key, value] of Object.entries(query)) {
            if (value === undefined || value === null || value === "")
                continue;
            url.searchParams.set(key, String(value));
        }
    }
    return url.toString();
}
export class AcePilotClient {
    config;
    cap;
    paidFetch;
    constructor(config) {
        this.config = config;
        this.cap = new SpendCap(config.maxSpendUsdc);
        if (config.privateKey) {
            const account = privateKeyToAccount(config.privateKey);
            this.paidFetch = wrapFetchWithPaymentFromConfig(fetch, {
                schemes: [
                    { network: "eip155:8453", client: new ExactEvmScheme(account) },
                ],
            });
        }
    }
    async getJson(path) {
        const res = await fetch(new URL(path, `${this.config.baseUrl}/`), {
            method: "GET",
            headers: jsonHeaders(),
        });
        return { status: res.status, body: await readJson(res) };
    }
    async call(path, query) {
        const url = buildUrl(this.config.baseUrl, path, query);
        const unpaid = await fetch(url, { method: "GET", headers: jsonHeaders() });
        const unpaidBody = await readJson(unpaid);
        if (unpaid.status !== 402) {
            // Paid routes must not leak answer content without a 402 + payment.
            if (unpaid.status >= 200 && unpaid.status < 300) {
                return {
                    status: unpaid.status,
                    charged: false,
                    body: {
                        error: "UNEXPECTED_UNPAID_SUCCESS",
                        detail: "Paid route returned an answer without a 402 and without a payment from this client. Answer content omitted.",
                    },
                };
            }
            return {
                status: unpaid.status,
                charged: false,
                stale: unpaid.status === 503 ? true : undefined,
                body: unpaidBody,
            };
        }
        const required = extractPaymentRequired(unpaid, unpaidBody);
        if (!this.paidFetch) {
            return {
                ...required,
                message: "No ACEPILOT_BUYER_PRIVATE_KEY set; not paying. Data, not advice.",
            };
        }
        const first = required.accepts[0];
        if (!first?.amount) {
            return { ...required, error: "NO_ACCEPTS", detail: "402 had no accepts[].amount" };
        }
        let amount;
        try {
            amount = BigInt(first.amount);
        }
        catch {
            return { ...required, error: "BAD_AMOUNT", detail: "accepts[].amount is not an integer" };
        }
        try {
            this.cap.assertCanSpend(amount);
        }
        catch (err) {
            return {
                ...required,
                error: "SESSION_SPEND_CAP",
                detail: err instanceof Error ? err.message : String(err),
                message: "Payment not sent. Data, not advice.",
            };
        }
        const paid = await this.paidFetch(url, { method: "GET", headers: jsonHeaders() });
        const paidBody = await readJson(paid);
        if (paid.status === 402) {
            return {
                ...extractPaymentRequired(paid, paidBody),
                error: "PAYMENT_FAILED",
                detail: "Server still returned 402 after a payment attempt.",
                message: "Payment was not accepted. Data, not advice.",
            };
        }
        if (paid.status >= 200 && paid.status < 300) {
            this.cap.record(amount);
            const header = paid.headers.get("PAYMENT-RESPONSE") ?? paid.headers.get("payment-response");
            let payment_response;
            if (header) {
                try {
                    payment_response = JSON.parse(Buffer.from(header, "base64").toString("utf8"));
                }
                catch {
                    payment_response = header;
                }
            }
            return { status: paid.status, charged: true, body: paidBody, payment_response };
        }
        return {
            status: paid.status,
            charged: false,
            stale: paid.status === 503 ? true : undefined,
            body: paidBody,
        };
    }
}
