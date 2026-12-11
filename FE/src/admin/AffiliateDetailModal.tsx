import { useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { AFFILIATE_STATUS_LABEL, type AdminAffiliate } from "../lib/admin/types";
import { IdCardImage } from "./IdCardImage";
import { Badge, Modal, fmtBps, fmtDate } from "./ui";

/**
 * Phiếu thông tin một CTV / team: loại tài khoản, trạng thái, hoa hồng, liên hệ, ngân hàng, CCCD.
 * Dùng ở trang Cộng tác viên và trang Nguồn đơn hàng; `children` (nếu có) hiện ngay dưới phần đầu, vd số liệu trong kỳ.
 */
/**
 * Tên CTV bấm được, mở phiếu thông tin (dùng ở các bảng có cột CTV). Chưa có hồ sơ (chưa tải xong, CTV đã xóa) thì chỉ hiện chữ.
 * Phiếu gắn vào body để không chịu kiểu chữ của ô bảng (bảng thành thẻ trên điện thoại).
 */
export function AffiliateName({ a, fallback, bold }: { a?: AdminAffiliate; fallback: string; bold?: boolean }) {
  const [open, setOpen] = useState(false);
  if (!a) return bold ? <b>{fallback}</b> : <>{fallback}</>;
  return (
    <>
      <button type="button" className={`ad-link ad-aff-name${bold ? " is-bold" : ""}`} aria-haspopup="dialog" onClick={(e) => { e.stopPropagation(); setOpen(true); }}>{a.fullName}</button>
      {open && createPortal(<AffiliateDetailModal a={a} onClose={() => setOpen(false)} />, document.body)}
    </>
  );
}

export function AffiliateDetailModal({ a, onClose, children }: { a: AdminAffiliate; onClose: () => void; children?: ReactNode }) {
  return (
    <Modal title={a.fullName} onClose={onClose}>
      <p className="ad-aff-badges">
        <Badge tone="blue">{a.isTeam ? "Team Kinh Doanh" : "Cộng tác viên"}</Badge>{" "}
        <Badge tone={a.status === "ACTIVE" ? "green" : a.status === "PENDING" ? "amber" : "red"}>{AFFILIATE_STATUS_LABEL[a.status] ?? a.status}</Badge>
      </p>
      {children}
      <dl className="ad-dl">
        <dt>Mã giới thiệu</dt><dd>{a.referralCode}</dd><dt>SĐT</dt><dd>{a.phone}</dd>
        <dt>Hoa hồng</dt><dd>{a.isTeam ? "Theo kỳ" : a.commissionRateBps != null ? fmtBps(a.commissionRateBps) : "Mặc định"}</dd>
        <dt>Hợp đồng</dt><dd>{a.contractStart ? `${fmtDate(a.contractStart)} – ${a.contractEnd ? fmtDate(a.contractEnd) : "không thời hạn"}` : "—"}</dd>
        <dt>Người giới thiệu</dt><dd>{a.referrer ? `${a.referrer.fullName} (${a.referrer.referralCode})` : "—"}</dd>
        <dt>Số CCCD</dt><dd>{a.idNumber ?? "—"}</dd>
        <dt>Mạng xã hội</dt><dd>{a.socialUrl ? <a className="ad-link" href={a.socialUrl} target="_blank" rel="noopener noreferrer">{a.socialUrl}</a> : "—"}</dd>
        <dt>Ngân hàng</dt><dd>{a.bankName ?? "—"}</dd><dt>Số tài khoản</dt><dd>{a.bankAccountNo ?? "—"}</dd><dt>Chủ tài khoản</dt><dd>{a.bankAccountHolder ?? "—"}</dd>
        <dt>Duyệt lúc</dt><dd>{fmtDate(a.approvedAt)}</dd><dt>Ghi chú</dt><dd>{a.note ?? "—"}</dd>
      </dl>
      <div className="ad-idcards">
        <IdCardImage path={`/affiliates/${a.id}/id-card/front`} label="CCCD mặt trước" />
        <IdCardImage path={`/affiliates/${a.id}/id-card/back`} label="CCCD mặt sau" />
      </div>
    </Modal>
  );
}
