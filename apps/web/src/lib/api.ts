import type { ApiDataResponse, ApiErrorPayload } from "@envel/contracts";

export class ApiError extends Error {
  status: number;
  code: string;
  details?: Record<string, unknown>;

  constructor(
    status: number,
    code: string,
    message: string,
    details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export async function apiFetch<T>(
  path: string,
  init: RequestInit = {},
): Promise<T> {
  const url = path.startsWith("/api/v1") ? path : `/api/v1${path}`;
  const headers = new Headers(init.headers);

  if (init.body !== undefined && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const response = await fetch(url, {
    ...init,
    headers,
    credentials: "include",
  });

  if (response.status === 204) {
    return undefined as T;
  }

  const json = (await response.json().catch(() => null)) as
    | ApiDataResponse<T>
    | ApiErrorPayload
    | null;

  if (!response.ok) {
    const errPayload = json as ApiErrorPayload | null;
    throw new ApiError(
      response.status,
      errPayload?.error?.code ?? "UNKNOWN_ERROR",
      errPayload?.error?.message ?? response.statusText ?? "Request failed",
      errPayload?.error?.details,
    );
  }

  if (json && "data" in json) {
    return json.data;
  }

  return json as T;
}
