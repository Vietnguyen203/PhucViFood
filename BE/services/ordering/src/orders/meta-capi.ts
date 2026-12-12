import { createHash } from 'node:crypto';
import { Logger } from '@nestjs/common';

/**
 * Meta (Facebook) Conversions API: gửi sự kiện "Purchase" từ máy chủ khi khách đặt đơn mới, để quảng cáo Facebook đo đơn
 * chính xác cả khi trình duyệt chặn Pixel. Cùng `event_id` = mã đơn với Pixel trên trình duyệt nên Facebook gộp, không đếm đôi.
 *
 * Chỉ gửi khi khách đã đồng ý cookie quảng cáo: Pixel chỉ chạy (và tạo cookie `_fbp`) sau khi khách bấm đồng ý, nên đơn không có
 * `_fbp` thì không gửi. SĐT, email được băm SHA-256 trước khi gửi theo yêu cầu của Meta.
 */

export interface MetaCapiConfig {
  pixelId: string;
  accessToken: string;
  /** Mã "Test events" trong Events Manager, chỉ dùng khi thử; null khi chạy thật. */
  testEventCode: string | null;
}

export const META_GRAPH_VERSION = 'v21.0';

export interface PurchaseInput {
  code: string;
  totalAmount: bigint;
  placedAt: Date;
  phone: string;
  email?: string | null;
  items: { productId: string; quantity: number; unitPrice: bigint }[];
}

export interface BrowserContext {
  cookieHeader?: string;
  clientIp?: string;
  userAgent?: string;
  /** Trang khách đặt hàng (header Referer). */
  sourceUrl?: string;
}

const sha256 = (v: string) => createHash('sha256').update(v).digest('hex');

/** SĐT Việt Nam về dạng Meta yêu cầu: chỉ chữ số, có mã nước 84 (0912... → 84912...). */
export function normalizePhone(raw: string): string | null {
  const digits = raw.replace(/\D/g, '');
  if (!digits) return null;
  if (digits.startsWith('84')) return digits;
  if (digits.startsWith('0')) return `84${digits.slice(1)}`;
  return `84${digits}`;
}

/** Đọc một cookie từ header Cookie. */
export function readCookie(header: string | undefined, name: string): string | null {
  if (!header) return null;
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) {
      const value = part.slice(i + 1).trim();
      try { return decodeURIComponent(value) || null; } catch { return value || null; }
    }
  }
  return null;
}

/** IP thật của khách: gateway ghi đè X-Forwarded-For bằng IP đã xác định (client không tự khai được), lấy giá trị đầu. */
export function firstForwardedIp(header: string | string[] | undefined): string | undefined {
  const raw = Array.isArray(header) ? header[0] : header;
  const ip = raw?.split(',')[0]?.trim();
  return ip || undefined;
}

/** Dựng payload sự kiện Purchase; null khi khách chưa đồng ý cookie quảng cáo (không có `_fbp`). */
export function buildPurchaseEvent(order: PurchaseInput, ctx: BrowserContext, testEventCode: string | null = null) {
  const fbp = readCookie(ctx.cookieHeader, '_fbp');
  if (!fbp) return null;
  const fbc = readCookie(ctx.cookieHeader, '_fbc');
  const phone = normalizePhone(order.phone);
  const email = order.email?.trim().toLowerCase();
  return {
    data: [{
      event_name: 'Purchase',
      event_time: Math.floor(order.placedAt.getTime() / 1000),
      event_id: order.code,
      action_source: 'website',
      ...(ctx.sourceUrl ? { event_source_url: ctx.sourceUrl } : {}),
      user_data: {
        ...(phone ? { ph: [sha256(phone)] } : {}),
        ...(email ? { em: [sha256(email)] } : {}),
        fbp,
        ...(fbc ? { fbc } : {}),
        ...(ctx.clientIp ? { client_ip_address: ctx.clientIp } : {}),
        ...(ctx.userAgent ? { client_user_agent: ctx.userAgent } : {}),
      },
      custom_data: {
        currency: 'VND',
        value: Number(order.totalAmount),
        order_id: order.code,
        content_type: 'product',
        content_ids: [...new Set(order.items.map((i) => i.productId))],
        contents: order.items.map((i) => ({ id: i.productId, quantity: i.quantity, item_price: Number(i.unitPrice) })),
        num_items: order.items.reduce((n, i) => n + i.quantity, 0),
      },
    }],
    ...(testEventCode ? { test_event_code: testEventCode } : {}),
  };
}

const logger = new Logger('MetaCapi');

/** Gửi nền, lỗi chỉ ghi log (không bao giờ làm hỏng đơn). Không cấu hình hoặc khách chưa đồng ý thì bỏ qua. */
export async function sendPurchase(config: MetaCapiConfig | null, order: PurchaseInput, ctx: BrowserContext, fetchImpl: typeof fetch = fetch): Promise<void> {
  if (!config) return;
  const body = buildPurchaseEvent(order, ctx, config.testEventCode);
  if (!body) return;
  try {
    const url = `https://graph.facebook.com/${META_GRAPH_VERSION}/${encodeURIComponent(config.pixelId)}/events?access_token=${encodeURIComponent(config.accessToken)}`;
    const res = await fetchImpl(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(8_000),
    });
    if (!res.ok) logger.warn(`Meta CAPI từ chối sự kiện đơn ${order.code}: HTTP ${res.status} ${(await res.text()).slice(0, 300)}`);
  } catch (e) {
    logger.warn(`Không gửi được sự kiện đơn ${order.code} tới Meta: ${e instanceof Error ? e.message : e}`);
  }
}
