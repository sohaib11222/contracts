export interface SessionUser {
  id: number;
  name: string;
  email: string;
  account_type: "shop" | "admin";
  email_verified: boolean;
  email_verification_required: boolean;
  shop: {
    id: number;
    name: string;
    phone?: string | null;
    address_line1?: string | null;
    address_line2?: string | null;
    city?: string | null;
    postal_code?: string | null;
    country?: string | null;
    timezone?: string;
    currency?: string | null;
    settings_version?: number;
    status: "pending" | "active" | "suspended";
  } | null;
  role: string | null;
  store_code?: string | null;
  operator_username?: string | null;
  operator_context?: string | null;
  workstation_trusted_until?: string | null;
  pin_set?: boolean;
  permissions: string[];
  /** Present only for CRM accounts authenticated through Vista Express 360. */
  vista_subscription?: {
    active: boolean;
    status: string;
    plan?: Record<string, unknown> | null;
    features?: Array<{ key?: string; feature_key?: string; title?: string; value?: unknown }> | null;
    expires_at?: string | null;
    checked_at?: string | null;
    renewal_url?: string | null;
  } | null;
}
export function canAccessVerifiedAccount(
  user: SessionUser | null | undefined,
): user is SessionUser {
  return (
    !!user &&
    (user.email_verified || user.email_verification_required === false)
  );
}
export interface ApiEnvelope<T> {
  data: T;
}
export class ApiError extends Error {
  status: number;
  errors: Record<string, string[]>;
  requestId?: string;
  code?: string;
  data?: unknown;
  constructor(
    status: number,
    message: string,
    errors: Record<string, string[]> = {},
    requestId?: string,
    /** Stable, machine-readable API reason when one is provided. */
    code?: string,
    /** Safe structured data returned with the API error. */
    data?: unknown,
  ) {
    super(message);
    this.status = status;
    this.errors = errors;
    this.requestId = requestId;
    this.code = code;
    this.data = data;
  }
}
export function safeReturn(value: string | null, fallback = "/") {
  return value &&
    /^\/(?![/\\])/.test(value) &&
    !value.includes("://") &&
    !value.startsWith("/auth")
    ? value
    : fallback;
}
export function createApi(actor: "shop" | "admin") {
  let context: string | null = null;
  let retired = false;
  const sameContext = (snapshot: string | null) => {
    if (retired || snapshot !== context)
      throw new ApiError(409, "The operator changed. Reload before continuing.", {}, undefined, "operator_context_changed");
  };
  const contextError = (status: number, code: unknown) => {
    if (actor === "shop" && (code === "operator_context_changed" || code === "operator_workstation_expired" || (status === 419 && context))) {
      window.dispatchEvent(new Event("optical:operator-context-expired"));
    }
  };
  const authPath = actor === "admin" ? "/admin/auth" : "/auth";
  async function request<T>(
    path: string,
    options: RequestInit = {},
  ): Promise<T> {
    const snapshot = context;
    sameContext(snapshot);
    const headers = new Headers(options.headers);
    if (actor === "shop" && snapshot) headers.set("X-Operator-Context", snapshot);
    headers.set("Accept", "application/json");
    headers.set("X-Requested-With", "XMLHttpRequest");
    if (options.body && !(options.body instanceof FormData))
      headers.set("Content-Type", "application/json");
    if (options.method && options.method !== "GET") {
      const csrf = await fetch("/api/v1" + authPath + "/csrf", {
        credentials: "same-origin",
        headers: snapshot && actor === "shop"
          ? { Accept: "application/json", "X-Operator-Context": snapshot }
          : { Accept: "application/json" },
      });
      if (!csrf.ok)
        throw new ApiError(
          csrf.status,
          "Unable to establish a secure session. Please try again.",
        );
      const { token } = await csrf.json();
      if (typeof token !== "string" || !token)
        throw new ApiError(
          419,
          "Unable to establish a secure session. Please try again.",
        );
      headers.set("X-CSRF-TOKEN", token);
    }
    sameContext(snapshot);
    const response = await fetch("/api/v1" + path, {
      ...options,
      credentials: "same-origin",
      headers,
    });
    sameContext(snapshot);
    if (response.status === 204) return undefined as T;
    if (!response.headers.get("content-type")?.includes("application/json"))
      throw new ApiError(
        response.status,
        "The server returned an unexpected response. Please try again.",
      );
    const body = await response.json();
    sameContext(snapshot);
    if (!response.ok) {
      contextError(response.status, body.code);
      if (response.status === 401 && !path.startsWith(authPath + "/"))
        window.dispatchEvent(new Event("optical:unauthenticated"));
      if (body.code === "vista360_subscription_required") {
        window.dispatchEvent(
          new CustomEvent("optical:vista-subscription-required", {
            detail: body.data,
          }),
        );
      }
      throw new ApiError(
        response.status,
        body.message || "Unable to complete this request.",
        body.errors || {},
        body.request_id,
        typeof body.code === "string" ? body.code : undefined,
        body.data,
      );
    }
    return body as T;
  }
  return {
    request,
    bindOperator: (next: string | null) => { context = next; },
    retireOperator: () => { retired = true; context = null; },
    download: async (path: string): Promise<Response> => {
      const snapshot = context;
      sameContext(snapshot);
      if (!/^\/(?![\/\\])/.test(path)) throw new ApiError(400, "Invalid download.");
      const headers: Record<string, string> = { "X-Requested-With": "XMLHttpRequest" };
      if (actor === "shop" && snapshot) headers["X-Operator-Context"] = snapshot;
      const response = await fetch("/api/v1" + path, { credentials: "same-origin", headers });
      sameContext(snapshot);
      if (!response.ok) {
        const body = await response.json().catch(() => ({}));
        sameContext(snapshot);
        contextError(response.status, body.code);
        throw new ApiError(response.status, body.message || "Unable to complete this request.");
      }
      return response;
    },
    auth: <T>(path: string, body?: object) =>
      request<T>(
        authPath + path,
        body ? { method: "POST", body: JSON.stringify(body) } : {},
      ),
    post: <T>(path: string, body: object = {}) =>
      request<T>(path, { method: "POST", body: JSON.stringify(body) }),
  };
}
