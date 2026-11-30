import { useState } from "react";
import { describeDiscount, fromLocalInput, toLocalInput, voucherState, type AdminVoucher, type VoucherState } from "../lib/admin/voucher";
import { formatVnd } from "../lib/money";
import { useAdmin } from "./AdminContext";
import { IconButton } from "./icons";
import { Badge, ConfirmModal, ErrorBox, Field, FormModal, Loading, Pager, useAction, useList } from "./ui";

const STATE_LABEL: Record<VoucherState, { text: string; tone: "gray" | "green" | "red" | "amber" | "blue" }> = {
  live: { text: "Đang dùng được", tone: "green" },
  off: { text: "Đã tắt", tone: "gray" },
  scheduled: { text: "Chưa đến giờ", tone: "blue" },
  expired: { text: "Hết hạn", tone: "red" },
  "used-up": { text: "Hết lượt", tone: "amber" },
};

const toNumberOrNull = (v: string): number | null => (v.trim() === "" ? null : Number(v));

function VoucherForm({ voucher, onClose, onSaved }: { voucher?: AdminVoucher; onClose: () => void; onSaved: () => void }) {
  const { adm, notify } = useAdmin();
  const [f, setF] = useState({
    code: voucher?.code ?? "", description: voucher?.description ?? "", discountType: voucher?.discountType ?? ("PERCENT" as "PERCENT" | "FIXED"),
    discountValue: String(voucher?.discountValue ?? ""), maxDiscount: voucher?.maxDiscount ? String(voucher.maxDiscount) : "",
    minSubtotal: String(voucher?.minSubtotal ?? 0), usageLimit: voucher?.usageLimit ? String(voucher.usageLimit) : "",
    startsAt: toLocalInput(voucher?.startsAt ?? null), endsAt: toLocalInput(voucher?.endsAt ?? null), isActive: voucher?.isActive ?? true,
  });
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((x) => ({ ...x, [k]: v }));
  const percent = f.discountType === "PERCENT";
  return (
    <FormModal title={voucher ? `Sửa mã ${voucher.code}` : "Thêm mã giảm giá"} wide onClose={onClose}
      onSubmit={async () => {
        const common = {
          description: f.description.trim() || null, discountType: f.discountType, discountValue: Number(f.discountValue),
          maxDiscount: percent ? toNumberOrNull(f.maxDiscount) : null, minSubtotal: Number(f.minSubtotal || 0), usageLimit: toNumberOrNull(f.usageLimit),
          startsAt: fromLocalInput(f.startsAt), endsAt: fromLocalInput(f.endsAt), isActive: f.isActive,
        };
        if (voucher) await adm(`/vouchers/${voucher.id}`, { method: "PATCH", body: common });
        else await adm("/vouchers", { method: "POST", body: { code: f.code.trim(), ...common } });
        notify("Đã lưu");
        onSaved();
      }}>
      {(err) => (
        <>
          <div className="ad-grid2 ad-form-balanced">
            <Field label="Mã *" error={err.code} hint={voucher ? "Mã không đổi sau khi tạo." : "Chữ, số, gạch ngang; khách gõ không phân biệt hoa thường."}>
              <input value={f.code} onChange={(e) => set("code", e.target.value.toUpperCase())} maxLength={32} disabled={!!voucher} autoFocus={!voucher} placeholder="VD GIAM10" />
            </Field>
            <Field label="Ghi chú (khách thấy khi áp mã)" error={err.description}>
              <input value={f.description} onChange={(e) => set("description", e.target.value)} maxLength={120} placeholder="Vd Giảm 10% đơn đầu" />
            </Field>
          </div>
          <div className="ad-grid2 ad-form-balanced">
            <Field label="Cách giảm *" error={err.discountType}>
              <select value={f.discountType} onChange={(e) => set("discountType", e.target.value as "PERCENT" | "FIXED")}>
                <option value="PERCENT">Theo phần trăm (%)</option>
                <option value="FIXED">Số tiền cố định (₫)</option>
              </select>
            </Field>
            <Field label={percent ? "Giảm bao nhiêu % *" : "Giảm bao nhiêu đồng *"} error={err.discountValue}>
              <input value={f.discountValue} onChange={(e) => set("discountValue", e.target.value)} inputMode="numeric" placeholder={percent ? "10" : "50000"} />
            </Field>
          </div>
          <div className="ad-grid2 ad-form-balanced">
            {percent && (
              <Field label="Giảm tối đa (₫)" error={err.maxDiscount} hint="Bỏ trống = không giới hạn.">
                <input value={f.maxDiscount} onChange={(e) => set("maxDiscount", e.target.value)} inputMode="numeric" placeholder="30000" />
              </Field>
            )}
            <Field label="Đơn tối thiểu (₫)" error={err.minSubtotal} hint="Giá trị sản phẩm (chưa gồm ship) cần đạt để dùng mã.">
              <input value={f.minSubtotal} onChange={(e) => set("minSubtotal", e.target.value)} inputMode="numeric" />
            </Field>
            <Field label="Tổng lượt dùng tối đa" error={err.usageLimit} hint="Bỏ trống = không giới hạn.">
              <input value={f.usageLimit} onChange={(e) => set("usageLimit", e.target.value)} inputMode="numeric" />
            </Field>
          </div>
          <div className="ad-grid2 ad-form-balanced">
            <Field label="Bắt đầu" error={err.startsAt} hint="Bỏ trống = dùng được ngay."><input type="datetime-local" value={f.startsAt} onChange={(e) => set("startsAt", e.target.value)} /></Field>
            <Field label="Kết thúc" error={err.endsAt} hint="Bỏ trống = không hết hạn."><input type="datetime-local" value={f.endsAt} onChange={(e) => set("endsAt", e.target.value)} /></Field>
          </div>
          <label className="ad-check"><input type="checkbox" checked={f.isActive} onChange={(e) => set("isActive", e.target.checked)} /> Đang bật</label>
        </>
      )}
    </FormModal>
  );
}

/** Quản lý mã giảm giá khách nhập ở bước thanh toán. Giảm vào giá sản phẩm, không giảm phí ship; hoa hồng CTV tính trên giá sau giảm. */
export default function VouchersPage() {
  const { adm } = useAdmin();
  const [page, setPage] = useState(1);
  const list = useList<AdminVoucher>("/vouchers", { page, pageSize: 20, sort: "-createdAt" });
  const [edit, setEdit] = useState<AdminVoucher | "new" | null>(null);
  const [del, setDel] = useState<AdminVoucher | null>(null);
  const act = useAction(list.reload);
  const items = list.data?.items ?? [];

  return (
    <>
      <div className="ad-head">
        <h1>Mã giảm giá</h1>
        <button className="ad-btn primary" onClick={() => setEdit("new")}>+ Thêm mã</button>
      </div>
      <p className="ad-muted">Khách nhập mã ở bước thanh toán. Mức giảm tính trên giá sản phẩm (không giảm phí ship); hoa hồng CTV tính trên giá sau giảm. Đơn bị hủy sẽ trả lại lượt dùng.</p>
      <ErrorBox error={list.error} onRetry={list.reload} />
      <Loading loading={list.loading && !list.data} empty={!list.loading && !list.error && items.length === 0} />
      {items.length > 0 && (
        <div className="ad-table-wrap">
          <table className="ad-table">
            <thead><tr><th>Mã</th><th>Mức giảm</th><th>Điều kiện</th><th className="num">Đã dùng</th><th>Hiệu lực</th><th>Trạng thái</th><th></th></tr></thead>
            <tbody>
              {items.map((v) => {
                const st = STATE_LABEL[voucherState(v)];
                const fmt = (iso: string | null) => (iso ? new Date(iso).toLocaleString("vi-VN", { dateStyle: "short", timeStyle: "short" }) : "");
                return (
                  <tr key={v.id}>
                    <td><b>{v.code}</b>{v.description && <div className="ad-muted">{v.description}</div>}</td>
                    <td>{describeDiscount(v)}</td>
                    <td className="ad-muted">{v.minSubtotal > 0 ? `Đơn từ ${formatVnd(v.minSubtotal)}` : "Không tối thiểu"}</td>
                    <td className="num">{v.usedCount}{v.usageLimit !== null ? ` / ${v.usageLimit}` : ""}</td>
                    <td className="ad-muted">{v.startsAt || v.endsAt ? `${fmt(v.startsAt) || "…"} → ${fmt(v.endsAt) || "…"}` : "Không giới hạn"}</td>
                    <td><Badge tone={st.tone}>{st.text}</Badge></td>
                    <td className="actions">
                      <div className="ad-row-actions">
                        <IconButton icon="edit" label="Sửa" onClick={() => setEdit(v)} />
                        <IconButton icon={v.isActive ? "eyeOff" : "eye"} label={v.isActive ? "Tắt" : "Bật"} disabled={act.busy} onClick={() => void act.run(() => adm(`/vouchers/${v.id}`, { method: "PATCH", body: { isActive: !v.isActive } }), v.isActive ? "Đã tắt" : "Đã bật")} />
                        <IconButton icon="trash" label="Xóa" tone="danger" onClick={() => setDel(v)} />
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <Pager meta={list.data?.meta} onPage={setPage} />
      {edit && <VoucherForm voucher={edit === "new" ? undefined : edit} onClose={() => setEdit(null)} onSaved={list.reload} />}
      {del && (
        <ConfirmModal title={`Xóa mã ${del.code}`} danger confirmLabel="Xóa" onClose={() => setDel(null)}
          message="Mã bị xóa hẳn, khách không dùng được nữa. Đơn đã dùng mã vẫn giữ số tiền đã giảm. Nếu chỉ muốn tạm dừng, hãy dùng nút Tắt."
          onConfirm={async () => { await adm(`/vouchers/${del.id}`, { method: "DELETE" }); list.reload(); }} />
      )}
    </>
  );
}
