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
      // Retry a few times: switching to the fixed app device sometimes needs the
      // source a moment to release the previous device.
      let recovered = false;
      for (let i = 0; i < 3 && !recovered; i++) {
        try {
          result = await sourceLogin(username, password, sum);
          recovered = true;
        } catch {
          await sleep(800);
        }
      }
      if (!recovered) {
        return NextResponse.json(
          {
            error:
              "Tài khoản đang bị khóa ở một thiết bị cũ mà máy chủ không tự giải phóng được. Cách xử lý: (1) dùng 'Quên mật khẩu' trên tuan123.daitheky.net để đặt lại mật khẩu (thường xóa khóa thiết bị), hoặc (2) nhờ Đại Thế Kỷ reset thiết bị cho số 0379386629. Sau khi vào lại 1 lần, app sẽ không bị khóa nữa.",
          },
          { status: 401 }
        );
      }
    }

    if (!result) {
      return NextResponse.json({ error: "Đăng nhập thất bại" }, { status: 401 });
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
