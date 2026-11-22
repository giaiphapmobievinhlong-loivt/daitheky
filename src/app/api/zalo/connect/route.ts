import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { getSession } from "@/lib/auth";
import { zaloConfigured, zaloPermissionUrl } from "@/lib/zalo";

// GET /api/zalo/connect → redirect to the Zalo OA permission page.
export async function GET(req: Request) {
  const session = await getSession();
  if (!session) return NextResponse.redirect(new URL("/login", req.url));
  if (!zaloConfigured()) {
    return NextResponse.redirect(new URL("/dashboard?zalo=notconfigured", req.url));
  }

  const state = crypto.randomUUID();
  const store = await cookies();
  store.set("zalo_oauth_state", state, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 600,
  });

  return NextResponse.redirect(zaloPermissionUrl(state));
}
