import { NextResponse } from "next/server";
import { z } from "zod";
import { getSession } from "@/lib/auth";
import { db } from "@/db";
import { posts } from "@/db/schema";
import { eq, sql } from "drizzle-orm";

const CHANNELS = ["fanpage", "fb", "group", "threads", "zalo"] as const;
const schema = z.object({ channel: z.enum(CHANNELS) });

/**
 * POST /api/listings/:id/posted  { channel }
 * Marks the listing as posted by the current user on that channel.
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });

  const { id } = await params;
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Kênh không hợp lệ" }, { status: 400 });
  const channel = parsed.data.channel;
  const now = new Date();

  const [row] = await db
    .insert(posts)
    .values({
      id: `${id}:${session.userId}`,
      listingId: id,
      userId: session.userId,
      username: session.username,
      fullName: session.fullName ?? session.username,
      channels: [channel],
      count: 1,
      firstPostedAt: now,
      lastPostedAt: now,
    })
    .onConflictDoUpdate({
      target: posts.id,
      set: {
        count: sql`${posts.count} + 1`,
        lastPostedAt: now,
        channels: sql`case when coalesce(${posts.channels}, '[]'::jsonb) @> ${JSON.stringify([channel])}::jsonb
          then ${posts.channels}
          else coalesce(${posts.channels}, '[]'::jsonb) || ${JSON.stringify([channel])}::jsonb end`,
      },
    })
    .returning();

  return NextResponse.json({
    posted: { channels: row.channels ?? [], count: row.count, lastPostedAt: row.lastPostedAt },
  });
}

/** DELETE /api/listings/:id/posted → clear the current user's posted marker. */
export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });
  const { id } = await params;
  await db.delete(posts).where(eq(posts.id, `${id}:${session.userId}`));
  return NextResponse.json({ ok: true });
}
