import { useState } from "react";
import { ApiError } from "../lib/api";
import { formatVnd } from "../lib/money";
import { useAsync } from "../lib/useAsync";
import type { AdminAffiliate } from "../lib/admin/types";
import {
  percentToBps, TEAM_PERIOD_STATUS_LABEL, TEAM_PERIOD_TYPE_LABEL, teamPeriodOptions, type TeamPeriod, type TeamPeriodType,
} from "../lib/teamPeriods";
import { useAdmin } from "./AdminContext";
import { IconButton } from "./icons";
import { Badge, ConfirmModal, ErrorBox, Field, FormModal, Loading, Modal, fmtBps, fmtDate } from "./ui";

const tone = (s: TeamPeriod["status"]) => (s === "PAID" ? "green" : s === "FINALIZED" ? "amber" : "blue") as "green" | "amber" | "blue";
const todayVn = () => new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10);
const rateError = (msg: string) => new ApiError(400, "VALIDATION_FAILED", msg, [{ field: "rateBps", messages: [msg] }]);

/** Đặt kỳ mới: chọn loại kỳ, kỳ cụ thể (mặc định kỳ hiện tại) và tỷ lệ %. */
function CreatePeriodModal({ team, onClose, onDone }: { team: AdminAffiliate; onClose: () => void; onDone: () => void }) {
  const { adm, notify } = useAdmin();
  const [type, setType] = useState<TeamPeriodType>("MONTH");
  const options = teamPeriodOptions(type, todayVn());
  const [start, setStart] = useState(() => options.find((o) => o.current)!.start);
  const [rate, setRate] = useState("");
  const [note, setNote] = useState("");
  const changeType = (t: TeamPeriodType) => { setType(t); setStart(teamPeriodOptions(t, todayVn()).find((o) => o.current)!.start); };
  return (
    <FormModal title={`Đặt kỳ hoa hồng: ${team.fullName}`} submitLabel="Đặt kỳ" onClose={onClose}
      onSubmit={async () => {
        const rateBps = percentToBps(rate);
        if (rateBps === null) throw rateError("Nhập tỷ lệ từ 0 đến 100%, vd 5 hoặc 5,5");
        await adm("/team-periods", { method: "POST", body: { affiliateId: team.id, periodType: type, periodStart: start, rateBps, note: note.trim() || undefined } });
        notify("Đã đặt kỳ hoa hồng");
        onDone();
      }}>
      {(err) => (
        <>
          <p className="ad-info">Hoa hồng của kỳ = doanh thu các đơn qua team <b>đã hoàn tất</b> trong kỳ (tiền hàng sau giảm giá, không gồm ship) × tỷ lệ. Hết kỳ bạn bấm <b>Chốt</b> để ghi số tiền.</p>
          <div className="ad-grid2">
            <Field label="Loại kỳ *" error={err.periodType}>
              <select value={type} onChange={(e) => changeType(e.target.value as TeamPeriodType)}>
                {(Object.keys(TEAM_PERIOD_TYPE_LABEL) as TeamPeriodType[]).map((t) => <option key={t} value={t}>{TEAM_PERIOD_TYPE_LABEL[t]}</option>)}
              </select>
            </Field>
            <Field label="Kỳ *" error={err.periodStart}>
              <select value={start} onChange={(e) => setStart(e.target.value)}>
                {options.map((o) => <option key={o.start} value={o.start}>{o.label}{o.current ? " (hiện tại)" : ""}</option>)}
              </select>
            </Field>
          </div>
          <Field label="Tỷ lệ hoa hồng (%) *" error={err.rateBps}><input value={rate} onChange={(e) => setRate(e.target.value)} inputMode="decimal" placeholder="vd 5" autoFocus /></Field>
          <Field label="Ghi chú" error={err.note}><input value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} /></Field>
        </>
      )}
    </FormModal>
  );
}

function EditRateModal({ p, onClose, onDone }: { p: TeamPeriod; onClose: () => void; onDone: () => void }) {
  const { adm, notify } = useAdmin();
  const [rate, setRate] = useState(String(p.rateBps / 100).replace(".", ","));
  const [note, setNote] = useState(p.note ?? "");
  return (
    <FormModal title={`Sửa kỳ: ${p.label}`} onClose={onClose}
      onSubmit={async () => {
        const rateBps = percentToBps(rate);
        if (rateBps === null) throw rateError("Nhập tỷ lệ từ 0 đến 100%, vd 5 hoặc 5,5");
        await adm(`/team-periods/${p.id}`, { method: "PATCH", body: { rateBps, note: note.trim() } });
        notify("Đã lưu");
        onDone();
      }}>
      {(err) => (
        <>
          <p className="ad-info">Tỷ lệ áp cho cả kỳ khi chốt. Nên thống nhất với team trước khi đổi.</p>
          <Field label="Tỷ lệ hoa hồng (%)" error={err.rateBps}><input value={rate} onChange={(e) => setRate(e.target.value)} inputMode="decimal" autoFocus /></Field>
          <Field label="Ghi chú" error={err.note}><input value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} /></Field>
        </>
      )}
    </FormModal>
  );
}

function PayModal({ p, onClose, onDone }: { p: TeamPeriod; onClose: () => void; onDone: () => void }) {
  const { adm, notify } = useAdmin();
  const [ref, setRef] = useState("");
  return (
    <FormModal title={`Đã chi: ${p.label}`} submitLabel="Xác nhận đã chi" onClose={onClose}
      onSubmit={async () => {
        await adm(`/team-periods/${p.id}/pay`, { method: "POST", body: { paymentReference: ref.trim() || undefined } });
        notify("Đã ghi nhận chi trả");
        onDone();
      }}>
      {(err) => (
        <>
          <p className="ad-info">Số tiền: <b>{formatVnd(p.amount ?? 0)}</b>. Chỉ bấm sau khi đã chuyển khoản cho team; không hoàn tác được.</p>
          <Field label="Mã giao dịch / ghi chú chuyển khoản" error={err.paymentReference}><input value={ref} onChange={(e) => setRef(e.target.value)} maxLength={100} autoFocus /></Field>
        </>
      )}
    </FormModal>
  );
}

/** Hoa hồng theo kỳ của một team CTV: đặt % từ đầu kỳ, chốt khi hết kỳ, đánh dấu đã chi. */
export function TeamPeriodsModal({ team, onClose }: { team: AdminAffiliate; onClose: () => void }) {
  const { adm, notify } = useAdmin();
  const list = useAsync(async (signal) => (await adm<TeamPeriod[]>(`/team-periods?affiliateId=${team.id}`, { signal })).data, [team.id]);
  const [creating, setCreating] = useState(false);
  const [edit, setEdit] = useState<TeamPeriod | null>(null);
  const [pay, setPay] = useState<TeamPeriod | null>(null);
  const [act, setAct] = useState<{ p: TeamPeriod; kind: "finalize" | "remove" } | null>(null);
  const rows = list.data ?? [];

  return (
    <Modal title={`Hoa hồng theo kỳ: ${team.fullName}`} onClose={onClose} wide>
      <div className="ad-head" style={{ marginBottom: 8 }}>
        <span className="ad-muted">Team không có hoa hồng theo từng đơn. Mỗi kỳ: doanh thu đơn hoàn tất × tỷ lệ bạn đặt.</span>
        <button className="ad-btn primary" type="button" onClick={() => setCreating(true)}>Đặt kỳ mới</button>
      </div>
      <ErrorBox error={list.error} onRetry={list.reload} />
      <Loading loading={list.loading && !list.data} />
      {list.data && rows.length === 0 && <p className="ad-muted">Chưa đặt kỳ nào. Bấm <b>Đặt kỳ mới</b> để đặt tỷ lệ cho tháng, quý hoặc năm.</p>}
      {rows.some((r) => r.revenueUnavailable) && <p className="ad-error" role="alert">Chưa lấy được doanh thu từ đơn hàng; thử tải lại sau.</p>}
      {rows.length > 0 && (
        <div className="ad-table-wrap">
          <table className="ad-table">
            <thead><tr><th>Kỳ</th><th className="num">Tỷ lệ</th><th className="num">Số đơn</th><th className="num">Doanh thu</th><th className="num">Hoa hồng</th><th>Trạng thái</th><th></th></tr></thead>
            <tbody>
              {rows.map((p) => (
                <tr key={p.id}>
                  <td style={{ whiteSpace: "nowrap" }}><b title={`${fmtDate(p.periodStart)} – ${fmtDate(p.periodEnd)}`}>{p.label}</b>{p.note && <div className="ad-muted" style={{ whiteSpace: "normal" }}>{p.note}</div>}</td>
                  <td className="num">{fmtBps(p.rateBps)}</td>
                  <td className="num">{p.orderCount ?? "—"}</td>
                  <td className="num">{p.revenue === null ? "—" : formatVnd(p.revenue)}</td>
                  <td className="num">
                    {p.amount !== null ? <b>{formatVnd(p.amount)}</b>
                      : p.estimatedAmount !== undefined ? <span className="ad-muted" title="Nếu chốt bây giờ">≈ {formatVnd(p.estimatedAmount)}</span> : "—"}
                  </td>
                  <td>
                    <Badge tone={tone(p.status)}>{TEAM_PERIOD_STATUS_LABEL[p.status]}</Badge>
                    {p.status === "OPEN" && <div className="ad-muted">{p.state === "UPCOMING" ? "Chưa tới kỳ" : p.state === "RUNNING" ? "Đang chạy" : "Đã hết kỳ, cần chốt"}</div>}
                    {p.status === "PAID" && <div className="ad-muted">{fmtDate(p.paidAt)}{p.paymentReference ? ` · ${p.paymentReference}` : ""}</div>}
                  </td>
                  <td className="actions">
                    <div className="ad-row-actions">
                      {p.status === "OPEN" && <IconButton icon="edit" label={`Sửa tỷ lệ ${p.label}`} onClick={() => setEdit(p)} />}
                      {p.canFinalize && <IconButton icon="check" label={`Chốt ${p.label}`} tone="primary" onClick={() => setAct({ p, kind: "finalize" })} />}
                      {p.status === "FINALIZED" && <IconButton icon="wallet" label={`Đã chi ${p.label}`} tone="primary" onClick={() => setPay(p)} />}
                      {p.status === "OPEN" && p.state !== "ENDED" && <IconButton icon="trash" label={`Xóa ${p.label}`} tone="danger" onClick={() => setAct({ p, kind: "remove" })} />}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="ad-muted">"≈" là số tiền nếu chốt bây giờ (team không thấy số này). Đơn hoàn trả sau khi đã chốt không tự trừ; nếu cần, trừ vào kỳ sau.</p>

      {creating && <CreatePeriodModal team={team} onClose={() => setCreating(false)} onDone={list.reload} />}
      {edit && <EditRateModal p={edit} onClose={() => setEdit(null)} onDone={list.reload} />}
      {pay && <PayModal p={pay} onClose={() => setPay(null)} onDone={list.reload} />}
      {act && (
        <ConfirmModal
          title={act.kind === "finalize" ? `Chốt ${act.p.label}` : `Xóa ${act.p.label}`} danger={act.kind === "remove"}
          confirmLabel={act.kind === "finalize" ? "Chốt kỳ" : "Xóa kỳ"} onClose={() => setAct(null)}
          message={act.kind === "finalize"
            ? <>Hệ thống tính lại doanh thu đơn hoàn tất của kỳ và ghi số tiền = doanh thu × {fmtBps(act.p.rateBps)}. Sau khi chốt không sửa tỷ lệ được nữa.</>
            : "Kỳ chưa chốt sẽ bị xóa; có thể đặt lại sau."}
          onConfirm={async () => {
            if (act.kind === "finalize") { await adm(`/team-periods/${act.p.id}/finalize`, { method: "POST" }); notify("Đã chốt kỳ"); }
            else { await adm(`/team-periods/${act.p.id}`, { method: "DELETE" }); notify("Đã xóa kỳ"); }
            list.reload();
          }} />
      )}
    </Modal>
  );
}
