import type { GetListPedidosQueryParameters, GetListPedidosResponse } from "@refigure/magalu-api";
import type { TokenManager } from "./token-manager.service";

export class MagaluValidationError extends Error {}

async function validationError(response: Response, company: string, offset?: number) {
    // Reconhecer apenas o erro conhecido. O corpo pode conter dados sensíveis.
    const body = await response.json().catch(() => null) as { details?: unknown } | null;
    const missingTenant = Array.isArray(body?.details) && body.details.some(detail =>
        detail?.location === "header" && detail.slug === "missing" &&
        typeof detail.field === "string" && detail.field.toLowerCase() === "x-tenant-id"
    );
    const requestId = response.headers.get("x-request-id");
    const reference = requestId && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(requestId)
        ? ` Request ID: ${requestId}.` : "";
    const hint = missingTenant
        ? " X-Tenant-Id ausente no serviço de pedidos. Confira se a integração no JP Token Manager foi autorizada para a organização da loja (choose_tenants=true)."
        : "";
    return new MagaluValidationError(
        `[${company}] Offset ${offset ?? 0}: Magalu: request failed with status 422.${hint}${reference}`
    );
}

/** Mantém rota e tipos da biblioteca; 403 não solicita refresh. */
export class MagaluOrdersClient {
    constructor(private readonly tokens: TokenManager, private readonly company: string,
        private readonly transport: (url: string, init: RequestInit) => Promise<Response> = (url, init) => fetch(url, init)) {}

    async getListPedidos(parameters: GetListPedidosQueryParameters): Promise<GetListPedidosResponse> {
        const query = new URLSearchParams();
        for (const [key, value] of Object.entries(parameters)) if (value !== undefined) query.set(key, String(value));
        for (let attempt = 0; attempt < 2; attempt++) {
            const token = this.tokens.getToken(this.company);
            let response: Response;
            try {
                response = await this.transport(`https://api.magalu.com/seller/v1/orders?${query}`, {
                    headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
                    signal: AbortSignal.timeout(30_000), redirect: "error",
                });
            } catch { throw new Error("Magalu: falha de transporte ou timeout."); }
            if (response.ok) {
                try { return await response.json() as GetListPedidosResponse; }
                catch { throw new Error("Magalu: resposta JSON inválida."); }
            }
            if (response.status === 422) throw await validationError(response, this.company, parameters._offset);
            await response.body?.cancel();
            if (response.status === 401 && attempt === 0) {
                await this.tokens.refresh(this.company, token);
                continue;
            }
            throw new Error(`Magalu: request failed with status ${response.status}`);
        }
        throw new Error("Magalu: falha de autenticação após recuperação do token.");
    }
}
