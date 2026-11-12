import { NextResponse } from "next/server";
import { z } from "zod";
import { sourceLogin, sourceLogout, decodeSourceJwt } from "@/lib/source-api";
import { createSession } from "@/lib/auth";
import { db } from "@/db";
import { sourceSessions } from "@/db/schema";
import { eq } from "drizzle-orm";

const schema = z.object({
  username: z.string().min(1),
  password: z.string().min(1),
  sum: z.string().min(1).max(128).optional(),
});

// The source blocks a new-device login until the old device logs out
// ("Bạn đang đăng nhập trên thiết bị mới...").
function isNewDeviceError(msg: string): boolean {
  return /thi[eế]t\s*b[ịi]/iu.test(msg);
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Thiếu tài khoản hoặc mật khẩu" }, { status: 400 });
  }
  const { username, password, sum } = parsed.data;

  try {
    let result;
    try {
      result = await sourceLogin(username, password, sum);
    } catch (e) {
      const msg = e instanceof Error ? e.message : "";
      if (!isNewDeviceError(msg)) throw e;

      // Locked to an old device. Free it using the last token we stored for
      // this account, then retry the login so the new device takes the slot.
      const prev = await db
        .select()
        .from(sourceSessions)
        .where(eq(sourceSessions.username, username))
        .limit(1);
      if (prev.length) {
        await sourceLogout(prev[0].token).catch(() => {});
        await sleep(600);
      }
      try {
        result = await sourceLogin(username, password, sum);
      } catch {
        // Still locked (no stored token yet, or source needs a manual logout).
        return NextResponse.json(
          {
            error:
              "Tài khoản đang đăng nhập ở thiết bị/trình duyệt khác. Hãy đăng xuất ở nơi đó (mở daitheky.vercel.app và bấm Đăng xuất) rồi thử lại. Sau lần này hệ thống sẽ tự giải phóng cho các lần sau.",
          },
          { status: 401 }
        );
      }
    }

    const { accessToken, user } = result;
    const jwt = decodeSourceJwt(accessToken);
    const userId = (jwt.id as string) || (user?.id as string) || username;

    // Remember the freshest token so a future new-device login can self-recover.
    await db
      .insert(sourceSessions)
      .values({ username, userId, token: accessToken, updatedAt: new Date() })
      .onConflictDoUpdate({
        target: sourceSessions.username,
        set: { token: accessToken, userId, updatedAt: new Date() },
      });

    await createSession({
      userId,
      username,
      fullName: (user?.full_name as string) || username,
      sourceToken: accessToken,
    });
    return NextResponse.json({ ok: true, fullName: user?.full_name ?? null });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Đăng nhập thất bại" },
      { status: 401 }
    );
  }
}
