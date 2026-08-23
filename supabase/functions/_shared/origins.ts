function normalizeOrigin(value: string, setting: string) {
  const candidate = value.trim();
  if (!candidate) throw new Error(`${setting} contains an empty origin`);

  let url: URL;
  try {
    url = new URL(candidate);
  } catch {
    throw new Error(`${setting} contains an invalid origin: ${candidate}`);
  }

  if (
    !["http:", "https:"].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.pathname !== "/" ||
    url.search ||
    url.hash
  ) {
    throw new Error(`${setting} must contain HTTP origins without paths: ${candidate}`);
  }

  return url.origin;
}

export function createOriginPolicy(
  configuredAppUrl: string,
  configuredAllowedOrigins?: string | null,
) {
  const appOrigin = normalizeOrigin(configuredAppUrl, "APP_URL");
  const allowedOrigins = new Set([appOrigin]);

  for (const entry of configuredAllowedOrigins?.split(",") ?? []) {
    if (entry.trim()) allowedOrigins.add(normalizeOrigin(entry, "ALLOWED_ORIGINS"));
  }

  function allowedOrigin(value: string | null) {
    if (!value) return null;

    try {
      const origin = normalizeOrigin(value, "request Origin");
      return allowedOrigins.has(origin) ? origin : null;
    } catch {
      return null;
    }
  }

  return {
    appUrl: new URL(appOrigin),
    allowedOrigin,
    appOriginForRequest(request: Request) {
      return allowedOrigin(request.headers.get("origin")) ?? appOrigin;
    },
    isRequestAllowed(request: Request) {
      const origin = request.headers.get("origin");
      return origin === null || allowedOrigin(origin) !== null;
    },
  };
}
