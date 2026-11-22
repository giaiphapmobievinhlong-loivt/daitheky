import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { db } from "@/db";
import { socialAccounts } from "@/db/schema";
import { eq } from "drizzle-orm";
import { zaloConfigured } from "@/lib/zalo";

// GET /api/zalo/status → current user's Zalo OA connection (no tokens leaked)
export async function GET() {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });

  const rows = await db
    .select()
    .from(socialAccounts)
    .where(eq(socialAccounts.id, `zalo:${session.userId}`))
    .limit(1);
  const acc = rows[0];

  return NextResponse.json({
    configured: zaloConfigured(),
    connected: !!acc,
    name: acc?.name ?? null,
    oaId: acc?.externalId ?? null,
  });
}
