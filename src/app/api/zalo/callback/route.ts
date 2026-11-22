import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { getSession } from "@/lib/auth";
import { db } from "@/db";
import { socialAccounts } from "@/db/schema";
import { exchangeCodeForToken, getOaProfile, zaloConfigured } from "@/lib/zalo";

// GET /api/zalo/callback?code=...&oa_id=...&state=...
export async function GET(req: Request) {
  const session = await getSession();
  if (!session) return NextResponse.redirect(new URL("/login", req.url));
  if (!zaloConfigured()) return NextResponse.redirect(new URL("/dashboard?zalo=notconfigured", req.url));

  const url = new URL(req.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const oaId = url.searchParams.get("oa_id");
  const err = url.searchParams.get("error");
  if (err) return NextResponse.redirect(new URL("/dashboard?zalo=cancelled", req.url));

  const store = await cookies();
  const savedState = store.get("zalo_oauth_state")?.value;
  if (!code || !state || !savedState || state !== savedState) {
    return NextResponse.redirect(new URL("/dashboard?zalo=badstate", req.url));
  }
  store.delete("zalo_oauth_state");

  try {
    const tok = await exchangeCodeForToken(code);
    if (!tok.access_token) {
      const msg = encodeURIComponent(tok.error_description || tok.message || "Không lấy được token Zalo");
      return NextResponse.redirect(new URL(`/dashboard?zalo=error&msg=${msg}`, req.url));
    }

    const expiresInSec = Number(tok.expires_in) || 0;
    const expiresAt = expiresInSec ? Math.floor(Date.now() / 1000) + expiresInSec : null;

    // Try to read the OA name; non-fatal if it fails.
    const profile = await getOaProfile(tok.access_token).catch(() => ({}) as { oa_id?: string; name?: string });

    const now = new Date();
    const id = `zalo:${session.userId}`;
    const values = {
      id,
      userId: session.userId,
      provider: "zalo",
      externalId: profile.oa_id ?? oaId ?? null,
      name: profile.name ?? "Zalo OA",
      userAccessToken: tok.access_token,
      refreshToken: tok.refresh_token ?? null,
      expiresAt,
      updatedAt: now,
    };
    await db
      .insert(socialAccounts)
      .values(values)
      .onConflictDoUpdate({
        target: socialAccounts.id,
        set: {
          externalId: values.externalId,
          name: values.name,
          userAccessToken: values.userAccessToken,
          refreshToken: values.refreshToken,
          expiresAt: values.expiresAt,
          updatedAt: now,
        },
      });

    return NextResponse.redirect(new URL("/dashboard?zalo=connected", req.url));
  } catch (e) {
    const msg = encodeURIComponent(e instanceof Error ? e.message : "error");
    return NextResponse.redirect(new URL(`/dashboard?zalo=error&msg=${msg}`, req.url));
  }
}
