import { z } from "zod";
export type OpenApiParam = {
    name: string;
    in?: string;
    required?: boolean;
    description?: string;
    schema?: {
        type?: string;
        enum?: unknown[];
        pattern?: string;
        default?: unknown;
        minimum?: number;
        maximum?: number;
    };
};
export type PaidRoute = {
    name: string;
    path: string;
    priceUsdc: string;
    summary: string;
    queryParams: OpenApiParam[];
};
export declare function paidRoutesFrom(catalogue: unknown, openapi: unknown): PaidRoute[];
export declare function toolDescription(route: PaidRoute): string;
export declare function inputSchemaFor(params: OpenApiParam[]): z.ZodObject<z.ZodRawShape>;
