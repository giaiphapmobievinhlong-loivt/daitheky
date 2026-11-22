/**
 * Zalo Official Account (OA) Open API helpers (v4 OAuth).
 *
 * Posting to a personal Zalo profile or a Zalo group is NOT possible via API —
 * only an Official Account can publish. The OA access_token is short-lived, so
 * we store the refresh_token and renew on demand.
 *
 * Flow:
 *  1. Redirect user to the permission page to authorize the app for their OA.
 *  2. Callback returns `code` + `oa_id`; exchange `code` for access/refresh tokens.
 *  3. Before each API call, refresh the access_token if it is near expiry.
 */
const OAUTH_BASE = "https://oauth.zaloapp.com/v4/oa";
export const ZALO_OPENAPI = "https://openapi.zalo.me/v3.0/oa";

export const ZALO_APP_ID = process.env.ZALO_APP_ID ?? "";
export const ZALO_APP_SECRET = process.env.ZALO_APP_SECRET ?? "";

// Pinned canonical callback (same reasoning as Facebook: must exactly match the
// redirect URI whitelisted in the Zalo app, and not vary per Vercel deploy).
const APP_BASE_URL = (process.env.APP_BASE_URL ?? "https://daitheky.vercel.app").replace(/\/+$/, "");

export function zaloConfigured(): boolean {
  return !!ZALO_APP_ID && !!ZALO_APP_SECRET;
}

export function zaloRedirectUri(): string {
  return `${APP_BASE_URL}/api/zalo/callback`;
}

/** Permission page the user is redirected to, to grant the app access to their OA. */
export function zaloPermissionUrl(state: string): string {
  const p = new URLSearchParams({
    app_id: ZALO_APP_ID,
    redirect_uri: zaloRedirectUri(),
    state,
  });
  return `https://oauth.zaloapp.com/v4/oa/permission?${p.toString()}`;
}

export type ZaloToken = {
  access_token?: string;
  refresh_token?: string;
  expires_in?: string | number; // seconds, Zalo returns it as a string
  error?: number;
  error_name?: string;
  error_description?: string;
  message?: string;
};

async function tokenRequest(body: Record<string, string>): Promise<ZaloToken> {
  const res = await fetch(`${OAUTH_BASE}/access_token`, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      secret_key: ZALO_APP_SECRET,
    },
    body: new URLSearchParams(body).toString(),
  });
  return res.json().catch(() => ({}) as ZaloToken);
}

/** Exchange the authorization `code` from the callback for access + refresh tokens. */
export function exchangeCodeForToken(code: string): Promise<ZaloToken> {
  return tokenRequest({ code, app_id: ZALO_APP_ID, grant_type: "authorization_code" });
}

/** Renew the access_token using a stored refresh_token (rotates the refresh_token too). */
export function refreshAccessToken(refreshToken: string): Promise<ZaloToken> {
  return tokenRequest({
    refresh_token: refreshToken,
    app_id: ZALO_APP_ID,
    grant_type: "refresh_token",
  });
}

/** Basic OA profile (id + name) using a valid access_token. */
export async function getOaProfile(
  accessToken: string
): Promise<{ oa_id?: string; name?: string; error?: number; message?: string }> {
  const res = await fetch(`${ZALO_OPENAPI}/getoa`, {
    headers: { access_token: accessToken },
  });
  const json = await res.json().catch(() => ({}));
  if (json?.data) return { oa_id: json.data.oa_id ?? json.data.oaid, name: json.data.name };
  return { error: json?.error, message: json?.message };
}
