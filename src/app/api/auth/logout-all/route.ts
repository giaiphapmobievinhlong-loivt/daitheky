import { NextResponse } from "next/server";
import { getSession, destroySession, revokeAllSessions } from "@/lib/auth";
import { sourceLogout } from "@/lib/source-api";

// Log the user out of EVERY device: bump their session revocation cutoff so all
// existing app tokens become invalid, free the source single-device slot, and
// clear the current cookie.
export async function POST() {
  const session = await getSession();
  if (!session) return NextResponse.json({ ok: true });

  await revokeAllSessions(session.userId);
  if (session.sourceToken) {
    await sourceLogout(session.sourceToken).catch(() => {});
  }
  await destroySession();
  return NextResponse.json({ ok: true });
}
