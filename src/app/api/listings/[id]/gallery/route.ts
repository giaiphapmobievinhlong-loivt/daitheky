import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { SourceAuthError } from "@/lib/source-api";
import { db } from "@/db";
import { listings } from "@/db/schema";
import { eq } from "drizzle-orm";

export const maxDuration = 30;

const API_BASE = process.env.SOURCE_API_BASE ?? "https://api-dtk.thangbk.com";

// The source returns each photo as `{ image, medium, thumb }`. On the detail
// endpoint these are plain URL strings; the upload endpoint uses `{ url }`
// objects. Accept both (and a bare string) so no photo is dropped.
type UrlField = string | { url?: string } | null | undefined;
type SourceImage = string | { image?: UrlField; medium?: UrlField; thumb?: UrlField; url?: string };

function urlOf(f: UrlField): string | undefined {
  if (!f) return undefined;
  if (typeof f === "string") return f;
  return f.url || undefined;
}

function pickUrl(i: SourceImage): string | undefined {
  if (!i) return undefined;
  if (typeof i === "string") return i;
  // Prefer full size, fall back to medium/thumb.
  return urlOf(i.image) || urlOf(i.medium) || urlOf(i.thumb) || i.url || undefined;
}

/**
 * GET /api/listings/:id/gallery
 * Fetches the full photo list for a listing from the source detail endpoint
 * (the search feed only returns the avatar). Uses the current user's token.
 */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });

  const { id } = await params;
  try {
    const res = await fetch(`${API_BASE}/bi-kip-tong/${id}`, {
      headers: {
        Accept: "application/json",
        "x-api-version": "v2",
        Authorization: `Bearer ${session.sourceToken}`,
      },
    });
    const json = await res.json().catch(() => ({}));
    if (res.status === 401 || res.status === 403 || json?.code === 401) {
      throw new SourceAuthError();
    }
    const detail = json?.detail ?? json;
    // Same order as the tuan123 detail page: approval_images first, then images.
    const imgs: SourceImage[] = [
      ...(Array.isArray(detail?.approval_images) ? detail.approval_images : []),
      ...(Array.isArray(detail?.images) ? detail.images : []),
    ];
    // Full-resolution urls, de-duplicated, keep order.
    const urls = Array.from(
      new Set(imgs.map(pickUrl).filter((u): u is string => !!u && /^https?:\/\//.test(u)))
    );
    // Cache the fetched image URLs on the listing so the Post dialog can show
    // them instantly next time without re-hitting the source.
    if (urls.length) {
      await db.update(listings).set({ images: urls }).where(eq(listings.id, id)).catch(() => {});
    }

    return NextResponse.json({ images: urls, count: urls.length });
  } catch (e) {
    if (e instanceof SourceAuthError) {
      return NextResponse.json({ error: e.message, reauth: true }, { status: 401 });
    }
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Không lấy được ảnh" },
      { status: 500 }
    );
  }
}
