import { useState } from "react";
import type { PartnerProfile } from "../lib/partner";
import { AFFILIATE_STATUS_LABEL } from "../lib/admin/types";
import { useAdmin } from "../admin/AdminContext";
import { ApiError, describeError } from "../lib/api";
import { Field, fieldErrors, fmtBps, fmtDate } from "../admin/ui";
import { IdCardImage } from "../admin/IdCardImage";
import { ACCEPTED_TYPES, fileProblem, prepareImage } from "../lib/imageUpload";
import { usePartner } from "./partnerContext";

type Side = "front" | "back";
const SIDE_LABEL: Record<Side, string> = { front: "CCCD mặt trước", back: "CCCD mặt sau" };

/** Chọn và tải ảnh CCCD một mặt (ảnh lưu riêng tư, chỉ CTV và admin xem được). */
function IdCardPicker({ side, onUploaded, version }: { side: Side; onUploaded: (side: Side) => void; version: number }) {
  const { adm, notify } = useAdmin();
  const [busy, setBusy] = useState(false);
  async function pick(file: File | undefined) {
    if (!file) return;
    const problem = fileProblem(file);
    if (problem) { notify(problem, "error"); return; }
    setBusy(true);
    try {
      const blob = await prepareImage(file, 1600);
      await adm(`/me/affiliate/id-card/${side}`, { method: "PUT", body: blob, timeoutMs: 60_000 });
      onUploaded(side);
    } catch (e) {
      notify(describeError(e, "Không tải được ảnh, vui lòng thử lại."), "error");
    } finally { setBusy(false); }
  }
  return (
    <div className="ad-idcard-pick">
      <IdCardImage path={`/me/affiliate/id-card/${side}`} label={SIDE_LABEL[side]} version={version} emptyText="Chưa chọn ảnh" />
      <label className="ad-btn small">
        {busy ? "Đang tải..." : "Chọn ảnh"}
        <input type="file" accept={ACCEPTED_TYPES.join(",")} hidden disabled={busy} onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = ""; }} />
      </label>
    </div>
  );
}

/** Lập hồ sơ (chưa có) hoặc sửa thông tin (đã có). Mã giới thiệu của CTV do hệ thống tự sinh; mã người giới thiệu (không bắt buộc), SĐT, số CCCD không đổi được sau khi gửi. */
export function ProfileForm({ profile, onSaved }: { profile?: PartnerProfile; onSaved: () => void }) {
  const { adm, notify } = useAdmin();
  const [f, setF] = useState({
    fullName: profile?.fullName ?? "", phone: profile?.phone ?? "", referrerCode: profile?.referrer?.referralCode ?? "",
    idNumber: profile?.idNumber ?? "", socialUrl: profile?.socialUrl ?? "",
    bankName: profile?.bankName ?? "", bankAccountNo: profile?.bankAccountNo ?? "", bankAccountHolder: profile?.bankAccountHolder ?? "",
  });
  const set = (k: keyof typeof f, v: string) => setF((x) => ({ ...x, [k]: v }));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  // Ảnh CCCD đã có (hồ sơ cũ) hoặc vừa tải trong phiên này; `version` để khung ảnh tải lại sau khi chọn ảnh mới.
  const [cards, setCards] = useState<Record<Side, boolean>>({ front: !!profile?.idCard?.front, back: !!profile?.idCard?.back });
  const [version, setVersion] = useState(0);
  const [agree, setAgree] = useState(false);
  const uploaded = (side: Side) => { setCards((c) => ({ ...c, [side]: true })); setVersion((v) => v + 1); setErrors((e) => ({ ...e, idCard: "" })); };

  async function save(ev: React.FormEvent) {
    ev.preventDefault();
    if (busy) return;
    if (!profile && !agree) { setErrors({ agree: "Vui lòng đánh dấu cam kết trước khi gửi." }); return; }
    if (!profile && (!cards.front || !cards.back)) {
      setErrors({ idCard: `Vui lòng chọn ảnh ${!cards.front && !cards.back ? "CCCD hai mặt" : !cards.front ? "CCCD mặt trước" : "CCCD mặt sau"}.` });
      return;
    }
    setBusy(true); setMessage(null); setErrors({});
    try {
      const bank = { bankName: f.bankName.trim() || undefined, bankAccountNo: f.bankAccountNo.trim() || undefined, bankAccountHolder: f.bankAccountHolder.trim() || undefined };
      if (profile) await adm("/me/affiliate", { method: "PATCH", body: { fullName: f.fullName.trim(), socialUrl: f.socialUrl.trim(), ...bank } });
      else await adm("/me/affiliate", { method: "POST", body: {
        fullName: f.fullName.trim(), phone: f.phone.trim(), idNumber: f.idNumber.trim(), ...(f.socialUrl.trim() ? { socialUrl: f.socialUrl.trim() } : {}),
        ...(f.referrerCode.trim() ? { referrerCode: f.referrerCode.trim().toLowerCase() } : {}), ...bank,
      } });
      notify(profile ? "Đã lưu hồ sơ" : "Đã gửi hồ sơ, chờ Phúc Vị duyệt");
      onSaved();
    } catch (e) {
      const fe = fieldErrors(e);
      setErrors(fe);
      setMessage(Object.keys(fe).length > 0 ? "Vui lòng kiểm tra lại các trường được đánh dấu." : e instanceof ApiError && e.status === 409 ? e.message : describeError(e));
    } finally { setBusy(false); }
  }

  return (
    <form className="ad-card ad-sheet" onSubmit={save} noValidate>
      <header className="ad-sheet-head">
        <span>Phúc Vị Foods · Chương trình cộng tác viên</span>
        <h2>{profile ? "Phiếu thông tin cộng tác viên" : "Phiếu đăng ký cộng tác viên"}</h2>
        {!profile && <p>Điền đủ các mục có dấu * để Phúc Vị duyệt. Số điện thoại, số CCCD và mã người giới thiệu không đổi được sau khi gửi.</p>}
      </header>

      <section className="ad-sheet-sec">
        <h3><b>1</b>Thông tin cá nhân</h3>
        <div className="ad-grid2">
          <Field label="Họ và tên *" error={errors.fullName}><input value={f.fullName} onChange={(e) => set("fullName", e.target.value)} maxLength={100} placeholder="Như trên CCCD" /></Field>
          <Field label="Số điện thoại *" error={errors.phone}><input value={f.phone} disabled={!!profile} onChange={(e) => set("phone", e.target.value)} inputMode="tel" placeholder="0912 345 678" /></Field>
          <Field label="Số CCCD *" error={errors.idNumber} hint={profile ? undefined : "12 chữ số trên thẻ căn cước."}><input value={f.idNumber} disabled={!!profile} onChange={(e) => set("idNumber", e.target.value.replace(/\D/g, ""))} inputMode="numeric" maxLength={12} /></Field>
          <Field label="Mã người giới thiệu" error={errors.referrerCode} hint={profile ? (profile.referrer ? profile.referrer.fullName : "Không có") : "Không bắt buộc."}><input value={f.referrerCode} disabled={!!profile} onChange={(e) => set("referrerCode", e.target.value)} autoCapitalize="none" maxLength={12} placeholder={profile ? undefined : "Vd linh4821"} /></Field>
          <div className="ad-span2">
            <Field label="Link Facebook / TikTok" error={errors.socialUrl} hint="Không bắt buộc. Trang bạn dùng để bán hàng."><input value={f.socialUrl} onChange={(e) => set("socialUrl", e.target.value)} maxLength={300} placeholder="https://facebook.com/..." /></Field>
          </div>
        </div>
      </section>

      <section className="ad-sheet-sec">
        <h3><b>2</b>Ảnh CCCD *</h3>
        <p className="ad-muted">Chụp rõ, đủ 4 góc thẻ. Ảnh chỉ Phúc Vị dùng để xác minh, không hiển thị công khai.</p>
        <div className="ad-idcards">
          <IdCardPicker side="front" onUploaded={uploaded} version={version} />
          <IdCardPicker side="back" onUploaded={uploaded} version={version} />
        </div>
        {errors.idCard && <p className="ad-error" role="alert">{errors.idCard}</p>}
      </section>

      <section className="ad-sheet-sec">
        <h3><b>3</b>Tài khoản nhận hoa hồng</h3>
        <div className="ad-grid2">
          <Field label="Ngân hàng" error={errors.bankName}><input value={f.bankName} onChange={(e) => set("bankName", e.target.value)} maxLength={100} placeholder="Vd Vietcombank" /></Field>
          <Field label="Số tài khoản" error={errors.bankAccountNo} hint="6-30 chữ số."><input value={f.bankAccountNo} onChange={(e) => set("bankAccountNo", e.target.value)} inputMode="numeric" /></Field>
          <div className="ad-span2">
            <Field label="Chủ tài khoản" error={errors.bankAccountHolder} hint="Viết hoa không dấu, như trên thẻ ngân hàng."><input value={f.bankAccountHolder} onChange={(e) => set("bankAccountHolder", e.target.value)} maxLength={100} placeholder="NGUYEN VAN A" /></Field>
          </div>
        </div>
      </section>

      <footer className="ad-sheet-foot">
        {!profile && (
          <label className="ad-check">
            <input type="checkbox" checked={agree} onChange={(e) => { setAgree(e.target.checked); setErrors((x) => ({ ...x, agree: "" })); }} />
            Tôi cam kết thông tin trên là đúng sự thật và đồng ý để Phúc Vị dùng để xác minh, chi trả hoa hồng.
          </label>
        )}
        {errors.agree && <p className="ad-error" role="alert">{errors.agree}</p>}
        {message && <p className="ad-error" role="alert">{message}</p>}
        <button className="ad-btn primary" type="submit" disabled={busy}>{busy ? "Đang lưu..." : profile ? "Lưu thay đổi" : "Gửi phiếu đăng ký"}</button>
      </footer>
    </form>
  );
}

export default function ProfilePage() {
  const { profile, reload } = usePartner();
  return (
    <>
      <div className="ad-head"><h1>Hồ sơ</h1></div>
      <dl className="ad-dl ad-card" style={{ marginBottom: 14 }}>
        <dt>Trạng thái</dt><dd>{AFFILIATE_STATUS_LABEL[profile.status] ?? profile.status}</dd>
        <dt>Hợp đồng</dt><dd>{profile.contractStart ? `${fmtDate(profile.contractStart)} → ${profile.contractEnd ? fmtDate(profile.contractEnd) : "không giới hạn"}` : "—"}</dd>
        <dt>Tỷ lệ hoa hồng</dt><dd>{profile.commissionRateBps != null ? fmtBps(profile.commissionRateBps) : "Mặc định"}</dd>
      </dl>
      <ProfileForm profile={profile} onSaved={reload} />
    </>
  );
}
