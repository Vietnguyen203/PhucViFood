import { api } from './api';

/** Cách phát một link video: nhúng khung (iframe), tệp video trực tiếp, hoặc chỉ mở link ở tab mới (link lạ không nhúng được). */
export type VideoSource =
  | { kind: 'iframe'; src: string; provider: 'youtube' | 'vimeo' | 'tiktok' | 'facebook'; portrait: boolean }
  | { kind: 'file'; src: string }
  | { kind: 'link'; href: string };

/** Mã video YouTube (11 ký tự) từ link watch, youtu.be, shorts, embed, live; không phải YouTube thì null. */
export function youtubeId(url: string | null | undefined): string | null {
  if (!url) return null;
  const m = /^https?:\/\/(?:www\.|m\.)?(?:youtube\.com\/(?:watch\?(?:[^#]*&)?v=|shorts\/|embed\/|live\/)|youtu\.be\/)([A-Za-z0-9_-]{11})(?:[?&#/].*)?$/.exec(url.trim());
  return m ? m[1] : null;
}

const FILE_RE = /\.(?:mp4|webm|ogg|ogv|mov|m4v)$/i;

/**
 * Nhận biết link video và cách phát: YouTube, Vimeo, TikTok, Facebook (nhúng khung); đuôi .mp4/.webm/.ogg/.mov/.m4v (thẻ video);
 * link http(s) khác chỉ mở ở tab mới. Không phải http(s) thì null. Địa chỉ khung nhúng luôn dựng từ mã đã tách, không dùng nguyên link khách nhập.
 */
export function resolveVideo(raw: string | null | undefined): VideoSource | null {
  const url = raw?.trim();
  if (!url) return null;
  let u: URL;
  try { u = new URL(url); } catch { return null; }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
  const host = u.hostname.toLowerCase().replace(/^(www|m|web)\./, '');

  const yt = youtubeId(url);
  if (yt) return { kind: 'iframe', provider: 'youtube', portrait: false, src: `https://www.youtube-nocookie.com/embed/${yt}?rel=0&modestbranding=1&autoplay=1` };

  if (host === 'vimeo.com' || host === 'player.vimeo.com') {
    const m = /^\/(?:video\/|(?:[^/]+\/)*)(\d{6,12})(?:\/([a-f0-9]{8,12}))?\/?$/.exec(u.pathname);
    if (m) return { kind: 'iframe', provider: 'vimeo', portrait: false, src: `https://player.vimeo.com/video/${m[1]}?autoplay=1${m[2] ? `&h=${m[2]}` : ''}` };
  }
  if (host === 'tiktok.com') {
    const m = /^\/(?:@[\w.-]+\/video|embed\/v2|player\/v1)\/(\d{10,25})\/?$/.exec(u.pathname);
    // Khung phát player/v1 tự giãn vừa khung 9:16 (embed/v2 cũ cao cố định, để lại vùng trắng bên dưới video).
    if (m) return { kind: 'iframe', provider: 'tiktok', portrait: true, src: `https://www.tiktok.com/player/v1/${m[1]}?autoplay=1&rel=0&music_info=0&description=0` };
  }
  // Link chia sẻ rút gọn (facebook.com/share/r/..., /share/v/...) khung nhúng của Facebook không đọc được ("Video không khả dụng"):
  // coi như link thường (mở tab mới); admin được nhắc dán link đầy đủ facebook.com/reel/<số>.
  if (host === 'fb.watch' || (host === 'facebook.com' && /^\/(?:[^/]+\/videos\/|watch\/?$|reel\/)/.test(u.pathname))) {
    const portrait = host === 'facebook.com' && u.pathname.startsWith('/reel/');
    return { kind: 'iframe', provider: 'facebook', portrait, src: `https://www.facebook.com/plugins/video.php?show_text=false&autoplay=true&href=${encodeURIComponent(u.origin + u.pathname + (u.pathname.startsWith('/watch') ? u.search : ''))}` };
  }
  if (FILE_RE.test(u.pathname)) return { kind: 'file', src: url };
  return { kind: 'link', href: url };
}

/** Chỉ cách phát ngay trên trang (khung nhúng hoặc tệp video); link lạ trả null. */
export function playableVideo(raw: string | null | undefined): Extract<VideoSource, { kind: 'iframe' | 'file' }> | null {
  const s = resolveVideo(raw);
  return s && s.kind !== 'link' ? s : null;
}

/**
 * Khung xem trước cho thẻ video chưa có ảnh bìa (Facebook, Vimeo): cùng khung nhúng nhưng TẮT tự phát,
 * nên chỉ hiện khung hình đầu của video; TikTok thì phát lặp không tiếng. YouTube đã có ảnh bìa; tệp video dùng khung đầu của thẻ video; link lạ không có.
 */
export function previewEmbed(raw: string | null | undefined): string | null {
  const s = resolveVideo(raw);
  if (!s || s.kind !== 'iframe' || s.provider === 'youtube') return null;
  // TikTok: không cấp ảnh bìa (oEmbed không trả thumbnail) và lúc dừng trình phát co ảnh bìa vào góc, nên phát lặp không tiếng, ẩn mọi nút.
  if (s.provider === 'tiktok') return `${s.src.split('?')[0]}?autoplay=1&muted=1&loop=1&controls=0&progress_bar=0&play_button=0&volume_control=0&fullscreen_button=0&timestamp=0&music_info=0&description=0&rel=0&closed_caption=0&native_context_menu=0`;
  return s.src.replace('autoplay=1', 'autoplay=0').replace('autoplay=true', 'autoplay=false');
}

/** Ảnh bìa YouTube (không tải khung phát cho tới khi khách bấm). */
export const youtubeThumb = (id: string) => `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;

/** Ảnh bìa: ảnh admin đặt, nếu không thì ảnh YouTube; video khác không có thì null. */
export function videoThumb(videoUrl: string, thumbnailUrl?: string | null): string | null {
  if (thumbnailUrl) return thumbnailUrl;
  const id = youtubeId(videoUrl);
  return id ? youtubeThumb(id) : null;
}

/** Video như khách thấy (trang chủ, trang sản phẩm). */
export interface PublicVideo { id: string; title: string; videoUrl: string; thumbnailUrl: string | null }

/** Số sản phẩm tối đa một video gắn vào (khớp backend). */
export const MAX_VIDEO_PRODUCTS = 20;
/** Số link video tối đa dán trong form sản phẩm (khớp backend). */
export const MAX_PRODUCT_VIDEOS = 8;
/** Độ dài tối đa của link video (khớp backend IsVideoUrl). */
export const VIDEO_URL_MAX = 2000;

/** Lý do link video không dùng được (null là được). Theo quy tắc backend: http(s), tối đa 2000 ký tự; thêm chặn link chia sẻ rút gọn của Facebook. */
export function videoLinkProblem(raw: string): string | null {
  const u = raw.trim();
  if (u.length > VIDEO_URL_MAX) return `link dài ${u.length} ký tự, tối đa ${VIDEO_URL_MAX}.`;
  const src = resolveVideo(u);
  if (!src) return 'link phải bắt đầu bằng http:// hoặc https://.';
  try { if (!new URL(u).hostname.includes('.')) return 'link không có tên miền đầy đủ.'; } catch { return 'link không hợp lệ.'; }
  if (isFacebookShareLink(u)) return 'link chia sẻ rút gọn của Facebook không phát được, hãy dùng link facebook.com/reel/... hoặc .../videos/...';
  return null;
}

/**
 * Video ở trang sản phẩm: video dán trong form sản phẩm trước (tiêu đề là tên sản phẩm), rồi video gắn sản phẩm ở trang Video;
 * bỏ link trùng.
 */
export function productVideoList(product: { name: string; videoUrls?: string[] | null }, linked: PublicVideo[]): PublicVideo[] {
  // Khóa so trùng theo video thật (vd youtu.be/x và youtube.com/watch?v=x là một video).
  const key = (url: string) => {
    const src = resolveVideo(url);
    return !src ? url : src.kind === 'iframe' || src.kind === 'file' ? src.src : src.href;
  };
  const own = (product.videoUrls ?? []).map((url, i) => ({ id: `own-${i}`, title: product.name, videoUrl: url, thumbnailUrl: null }));
  const seen = new Set<string>();
  return [...own, ...linked].filter((v) => {
    const k = key(v.videoUrl);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

/** Video trang chủ; có productId thì là video gắn với sản phẩm đó (trang chi tiết). */
export async function fetchVideos(signal?: AbortSignal, productId?: string): Promise<PublicVideo[]> {
  const q = productId ? `?productId=${encodeURIComponent(productId)}` : '';
  return (await api<PublicVideo[]>(`/public/videos${q}`, { signal })).data;
}

/** Link chia sẻ rút gọn của Facebook (không nhúng được, cần đổi sang link đầy đủ). */
export function isFacebookShareLink(raw: string | null | undefined): boolean {
  try {
    const u = new URL(String(raw ?? '').trim());
    return u.hostname.replace(/^(www|m|web)\./, '') === 'facebook.com' && /^\/share\//.test(u.pathname);
  } catch {
    return false;
  }
}
