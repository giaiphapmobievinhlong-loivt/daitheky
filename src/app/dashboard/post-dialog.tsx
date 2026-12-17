"use client";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Combobox } from "@/components/ui/combobox";
import { buildPost } from "@/lib/post-template";
import { makeZip } from "@/lib/zip";
import type { ListingDTO } from "@/lib/types";
import { Copy, Download, ExternalLink, Loader2, Rocket, Send, Check, CheckCircle2 } from "lucide-react";

const FB_PROFILE = "https://www.facebook.com/";
const FB_GROUPS = "https://www.facebook.com/groups/feed/";
const THREADS = "https://www.threads.net/";
const ZALO = "https://chat.zalo.me/";

export const CHANNEL_LABELS: Record<string, string> = {
  fanpage: "Fanpage",
  fb: "FB cá nhân",
  group: "Group",
  threads: "Threads",
  zalo: "Zalo",
};
/** daitheky.net thumbnails/medium (`.th.` / `.md.`) → original full-size URL. */
const fullSize = (u: string) =>
  /daitheky\.net\//i.test(u) ? u.replace(/\.(th|md)\.(jpe?g|png|webp)(\?.*)?$/i, ".$2$3") : u;

export const channelLabels = (cs: string[]) => cs.map((c) => CHANNEL_LABELS[c] ?? c).join(", ");

export function PostDialog({
  listing,
  open,
  onOpenChange,
  onPosted,
}: {
  listing: ListingDTO | null;
  open: boolean;
  onOpenChange: (v: boolean) => void;
  /** Called with the new posted marker (or null when cleared). */
  onPosted?: (id: string, posted: ListingDTO["posted"]) => void;
}) {
  const initial = useMemo(() => (listing ? buildPost(listing) : ""), [listing]);
  const [text, setText] = useState(initial);
  const [downloading, setDownloading] = useState(false);

  // images
  const [gallery, setGallery] = useState<string[]>([]);
  const [loadingGallery, setLoadingGallery] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [broken, setBroken] = useState<Set<string>>(new Set()); // images that failed to load
  const MAX_PHOTOS = 20; // Facebook multi-photo post cap

  // facebook
  const [fbPages, setFbPages] = useState<{ id: string; name: string }[]>([]);
  const [selectedPage, setSelectedPage] = useState("");
  const [posting, setPosting] = useState(false);

  useEffect(() => setText(initial), [initial]);

  // posted marker shown in the dialog (kept locally so it updates live)
  const [posted, setPosted] = useState<ListingDTO["posted"]>(null);
  useEffect(() => setPosted(listing?.posted ?? null), [listing]);

  const allImages = useMemo(() => {
    if (!listing) return [];
    // The source's avatar is a tiny thumbnail (`xxx.th.jpg`, ~8 KB) — posting it
    // makes the first Facebook photo small and blurry. Use the full-size file
    // (`xxx.jpg`) instead; it's usually already in the gallery, so the Set
    // de-duplicates it.
    const all = [listing.avatar, ...gallery, ...(listing.surveyPhotos ?? [])]
      .filter((x): x is string => !!x)
      .map(fullSize);
    return Array.from(new Set(all));
  }, [listing, gallery]);

  // When the dialog opens for a listing: show cached images instantly, then
  // refresh the full gallery from the source in the background.
  useEffect(() => {
    if (!open || !listing) return;
    const cached = Array.isArray(listing.images)
      ? listing.images.filter((x): x is string => typeof x === "string")
      : [];
    setGallery(cached);
    setBroken(new Set());
    setLoadingGallery(true);
    fetch(`/api/listings/${listing.id}/gallery`)
      .then((r) => (r.ok ? r.json() : { images: [] }))
      .then((j) => {
        const fresh = Array.isArray(j.images) ? j.images : [];
        if (fresh.length) setGallery(fresh);
      })
      .catch(() => {})
      .finally(() => setLoadingGallery(false));

    fetch("/api/facebook/status")
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (j?.connected && Array.isArray(j.pages)) {
          setFbPages(j.pages);
          setSelectedPage((p) => p || j.pages[0]?.id || "");
        } else setFbPages([]);
      })
      .catch(() => setFbPages([]));
  }, [open, listing]);

  // default-select every image whenever the image set changes
  useEffect(() => {
    setSelected(new Set(allImages));
  }, [allImages]);

  // Good images = not failed to load. Selected-for-posting excludes broken ones.
  const goodImages = useMemo(
    () => allImages.filter((x) => !broken.has(x)),
    [allImages, broken]
  );
  const selectedImages = useMemo(
    () => goodImages.filter((x) => selected.has(x)),
    [goodImages, selected]
  );

  function toggle(src: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(src)) next.delete(src);
      else next.add(src);
      return next;
    });
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      toast.success("Đã sao chép nội dung — giờ dán vào bài đăng");
      return true;
    } catch {
      toast.error("Không sao chép được, hãy chọn và copy thủ công");
      return false;
    }
  }

  // Fetch the selected photos through our proxy (avoids CORS / hotlink issues).
  async function fetchSelected(): Promise<File[]> {
    const prefix = `nha_${listing?.id?.slice(0, 6) || "anh"}`;
    const results: (File | null)[] = new Array(selectedImages.length).fill(null);
    let next = 0;
    async function worker() {
      while (next < selectedImages.length) {
        const i = next++;
        try {
          const res = await fetch(`/api/download?url=${encodeURIComponent(selectedImages[i])}`);
          if (!res.ok) continue;
          const blob = await res.blob();
          const type = blob.type || "image/jpeg";
          const ext = type.includes("png") ? "png" : type.includes("webp") ? "webp" : "jpg";
          results[i] = new File([blob], `${prefix}_${i + 1}.${ext}`, { type });
        } catch {}
      }
    }
    await Promise.all(Array.from({ length: Math.min(4, selectedImages.length) }, worker));
    return results.filter((f): f is File => !!f);
  }

  function saveBlob(blob: Blob, name: string) {
    const href = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = href;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(href), 60_000);
  }

  // Phones/tablets: the share sheet lets the user "Lưu ảnh" straight into Photos.
  function canShareFiles(files: File[]) {
    const mobile =
      typeof window !== "undefined" && window.matchMedia?.("(pointer: coarse)").matches;
    return !!(mobile && navigator.canShare?.({ files }));
  }

  async function shareFiles(files: File[]) {
    try {
      await navigator.share({ files });
      return true;
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") return true; // user cancelled
      // Lost the click "gesture" while fetching → ask for one more tap.
      toast("Ảnh đã sẵn sàng", {
        description: `${files.length} ảnh — bấm để lưu vào máy`,
        duration: 20_000,
        action: { label: "Lưu ảnh", onClick: () => navigator.share({ files }).catch(() => {}) },
      });
      return false;
    }
  }

  async function downloadSelected() {
    if (selectedImages.length === 0) {
      toast.info("Chưa chọn ảnh nào");
      return;
    }
    setDownloading(true);
    const tid = toast.loading(`Đang tải ${selectedImages.length} ảnh...`);
    try {
      const files = await fetchSelected();
      toast.dismiss(tid);
      if (files.length === 0) {
        toast.error("Không tải được ảnh nào, thử lại sau");
        return;
      }
      const failed = selectedImages.length - files.length;
      if (canShareFiles(files)) {
        await shareFiles(files);
      } else if (files.length === 1) {
        saveBlob(files[0], files[0].name);
        toast.success("Đã tải 1 ảnh về máy");
      } else {
        const zip = await makeZip(files.map((f) => ({ name: f.name, blob: f })));
        saveBlob(zip, `nha_${listing?.id?.slice(0, 6) || "anh"}_${files.length}anh.zip`);
        toast.success(`Đã tải ${files.length} ảnh (file .zip) về máy`);
      }
      if (failed > 0) toast.warning(`${failed} ảnh không tải được, đã bỏ qua`);
    } finally {
      toast.dismiss(tid);
      setDownloading(false);
    }
  }

  // Remember that this listing was posted (per user) so the list can mark it.
  async function markPosted(channel: string) {
    if (!listing) return;
    try {
      const res = await fetch(`/api/listings/${listing.id}/posted`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ channel }),
      });
      if (res.ok) {
        const j = await res.json();
        setPosted(j.posted);
        onPosted?.(listing.id, j.posted);
      }
    } catch {}
  }

  async function clearPosted() {
    if (!listing) return;
    const res = await fetch(`/api/listings/${listing.id}/posted`, { method: "DELETE" });
    if (res.ok) {
      setPosted(null);
      onPosted?.(listing.id, null);
      toast.success("Đã bỏ đánh dấu đã đăng");
    } else toast.error("Không bỏ đánh dấu được");
  }

  function openPlatform(url: string) {
    window.open(url, "_blank", "noopener,noreferrer");
  }

  async function prepareAndOpen(url: string, channel: string) {
    // Open the tab and copy immediately, while the click still counts as a user
    // action — doing it after the downloads makes browsers block the popup.
    const copied = copy();
    openPlatform(url);
    markPosted(channel);
    await copied;
    await downloadSelected();
  }

  async function postFanpage() {
    if (!selectedPage) {
      toast.error("Chọn Trang để đăng");
      return;
    }
    const photos = selectedImages.slice(0, MAX_PHOTOS);
    if (selectedImages.length > MAX_PHOTOS) {
      toast.info(`Facebook chỉ cho đăng tối đa ${MAX_PHOTOS} ảnh/bài — sẽ đăng ${MAX_PHOTOS} ảnh đầu`);
    }
    setPosting(true);
    try {
      const res = await fetch("/api/facebook/post", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pageId: selectedPage, message: text, photoUrls: photos }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Đăng thất bại");
      toast.success(
        json.posted ? `Đã đăng lên Fanpage (${json.posted} ảnh)` : "Đã đăng lên Fanpage"
      );
      markPosted("fanpage");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Lỗi đăng Fanpage");
    } finally {
      setPosting(false);
    }
  }

  const platforms = [
    { key: "fb", label: "Facebook cá nhân", url: FB_PROFILE },
    { key: "group", label: "Group Facebook", url: FB_GROUPS },
    { key: "threads", label: "Threads", url: THREADS },
    { key: "zalo", label: "Zalo", url: ZALO },
  ];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>Soạn & đăng bài</DialogTitle>
          {posted && (
            <div className="flex flex-wrap items-center gap-2 rounded-md bg-emerald-50 px-3 py-2 text-sm text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200">
              <CheckCircle2 className="h-4 w-4" />
              <span>
                Bạn đã đăng căn này {posted.count} lần
                {" · "}
                {channelLabels(posted.channels)}
                {" · lần cuối "}
                {new Date(posted.lastPostedAt).toLocaleString("vi-VN")}
              </span>
              <button className="ml-auto text-xs underline" onClick={clearPosted}>
                Bỏ đánh dấu
              </button>
            </div>
          )}
          <DialogDescription>
            Chọn ảnh muốn dùng (bỏ tick ảnh có người). Chỉ ảnh được tick mới được
            tải/đăng.
          </DialogDescription>
        </DialogHeader>

        {/* Image picker */}
        <div className="space-y-1">
          <div className="flex items-center justify-between text-sm">
            <span className="font-medium">
              Ảnh ({selectedImages.length}/{goodImages.length} đã chọn)
              {loadingGallery && <Loader2 className="inline ml-2 h-3 w-3 animate-spin" />}
            </span>
            <div className="flex gap-2">
              <button
                className="text-xs text-primary hover:underline"
                onClick={() => setSelected(new Set(goodImages))}
              >
                Chọn tất cả
              </button>
              <button
                className="text-xs text-muted-foreground hover:underline"
                onClick={() => setSelected(new Set())}
              >
                Bỏ chọn
              </button>
            </div>
          </div>
          <div className="grid grid-cols-5 gap-2 max-h-[220px] overflow-y-auto">
            {allImages.map((src) => {
              if (broken.has(src)) return null; // hide images that failed to load
              const on = selected.has(src);
              return (
                <button
                  key={src}
                  type="button"
                  onClick={() => toggle(src)}
                  className={`relative aspect-square overflow-hidden rounded-md border-2 ${
                    on ? "border-primary" : "border-transparent opacity-50"
                  }`}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={src}
                    alt=""
                    className="h-full w-full object-cover"
                    onError={() =>
                      setBroken((prev) => {
                        const next = new Set(prev);
                        next.add(src);
                        return next;
                      })
                    }
                  />
                  {on && (
                    <span className="absolute right-0.5 top-0.5 rounded-full bg-primary text-primary-foreground">
                      <Check className="h-3.5 w-3.5" />
                    </span>
                  )}
                </button>
              );
            })}
            {!loadingGallery && goodImages.length === 0 && (
              <span className="col-span-5 text-sm text-muted-foreground">Không có ảnh</span>
            )}
          </div>
        </div>

        <Textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          className="min-h-[200px] font-mono text-sm"
        />

        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" onClick={copy}>
            <Copy /> Sao chép nội dung
          </Button>
          <Button variant="outline" onClick={downloadSelected} disabled={downloading}>
            {downloading ? <Loader2 className="animate-spin" /> : <Download />}
            Tải ảnh đã chọn ({selectedImages.length})
          </Button>
        </div>

        {fbPages.length > 0 && (
          <div className="space-y-2 rounded-lg border p-3">
            <div className="text-sm font-medium flex items-center gap-2">
              <Send className="h-4 w-4" /> Đăng tự động lên Fanpage
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="w-60">
                <Combobox
                  value={selectedPage}
                  onChange={setSelectedPage}
                  placeholder="Chọn Trang"
                  searchPlaceholder="Tìm Trang..."
                  options={fbPages.map((p) => ({ value: p.id, label: p.name }))}
                />
              </div>
              <Button onClick={postFanpage} disabled={posting}>
                {posting ? <Loader2 className="animate-spin" /> : <Send />}
                Đăng lên Trang
              </Button>
            </div>
          </div>
        )}

        <div className="space-y-2">
          <div className="text-sm font-medium flex items-center gap-2">
            <Rocket className="h-4 w-4" /> Đăng tay (cá nhân / Group / Threads / Zalo)
          </div>
          <div className="flex flex-wrap gap-2">
            {platforms.map((p) => (
              <Button key={p.key} variant="outline" onClick={() => prepareAndOpen(p.url, p.key)}>
                <ExternalLink /> {p.label}
              </Button>
            ))}
          </div>
        </div>

        <div className="flex items-start gap-1 text-xs text-muted-foreground">
          <Badge variant="secondary">Lưu ý</Badge>
          <span>
            Đăng tay: app copy nội dung + tải ảnh đã chọn + mở trang, anh/chị dán và
            chọn ảnh. Meta không cho đăng tự động cá nhân/Group.
          </span>
        </div>
      </DialogContent>
    </Dialog>
  );
}
