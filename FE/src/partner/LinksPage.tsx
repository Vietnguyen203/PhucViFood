import { useEffect, useState } from "react";
import { PRODUCT_PLACEHOLDER } from "../components/CartDrawer";
import { fetchProducts } from "../lib/catalog";
import { formatVnd } from "../lib/money";
import { referralUrl, shareUrl, type PartnerLink } from "../lib/partner";
import { useAsync } from "../lib/useAsync";
import { usePartner } from "./partnerContext";
import { useAdmin } from "../admin/AdminContext";
import { Badge, ErrorBox, Field, FormModal, Loading, Pager, fmtDate } from "../admin/ui";

const PRODUCT_PAGE_SIZE = 10;

/**
 * Link theo sản phẩm: mỗi sản phẩm một link, dán được ở mọi nơi (Facebook, Zalo, TikTok...).
 * Khách bấm vào là tới thẳng trang sản phẩm; kênh do trang đón link tự nhận biết nên không cần tạo link riêng cho từng kênh.
 */
function ProductLinks({ code, copy }: { code: string; copy: (url: string) => void }) {
  const [text, setText] = useState("");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  // Gõ xong 300ms mới tìm, đỡ gọi API mỗi phím.
  useEffect(() => {
    const t = window.setTimeout(() => { setQ(text.trim()); setPage(1); }, 300);
    return () => window.clearTimeout(t);
  }, [text]);
  const list = useAsync((signal) => fetchProducts({ q, page, pageSize: PRODUCT_PAGE_SIZE, sort: "name" }, signal), [q, page]);
  const origin = window.location.origin;
  const items = list.data?.items ?? [];
  return (
    <section className="pt-product-links" aria-labelledby="product-links-title">
      <h2 id="product-links-title">Link sản phẩm</h2>
      <p className="ad-muted">
        Một link dùng được ở mọi nơi: Facebook, Zalo, TikTok, Instagram... Khách bấm vào là tới thẳng trang sản phẩm.
        Hệ thống tự nhận biết khách đến từ ứng dụng nào (khách chép link rồi mở bằng trình duyệt khác thì ghi là "không rõ kênh", đơn vẫn tính cho bạn).
      </p>
      <div className="pt-home-link">
        <span><b>Link trang chủ</b><small>{referralUrl(origin, code)}</small></span>
        <button type="button" className="ad-btn small" onClick={() => copy(referralUrl(origin, code))}>Sao chép</button>
      </div>
      <input className="ad-combo-search" type="search" value={text} onChange={(e) => setText(e.target.value)} placeholder="Tìm sản phẩm theo tên..." aria-label="Tìm sản phẩm để lấy link" />
      <ErrorBox error={list.error} onRetry={list.reload} />
      <Loading loading={list.loading && !list.data} />
      {!list.loading && !list.error && list.data && items.length === 0 && <p className="ad-muted">{q ? "Không có sản phẩm khớp tên này." : "Cửa hàng chưa có sản phẩm đang bán."}</p>}
      {items.length > 0 && (
        <ul className="pt-product-list">
          {items.map((p) => {
            const url = referralUrl(origin, code, p.slug);
            return (
              <li key={p.id}>
                <img src={p.imageUrl ?? PRODUCT_PLACEHOLDER} alt="" loading="lazy" />
                <span className="pt-product-text">
                  <a href={`/products/${encodeURIComponent(p.slug)}`} target="_blank" rel="noreferrer"><b>{p.name}</b></a>
                  <small>{formatVnd(p.price)}{p.unit ? ` · ${p.unit}` : ""}</small>
                  <small className="pt-product-url">{url}</small>
                </span>
                <button type="button" className="ad-btn small primary" onClick={() => copy(url)} aria-label={`Sao chép link ${p.name}`}>Sao chép link</button>
              </li>
            );
          })}
        </ul>
      )}
      <Pager meta={list.data?.pagination} onPage={setPage} />
    </section>
  );
}

const SUGGEST = [["facebook", "Facebook"], ["tiktok", "TikTok"], ["zalo", "Zalo"], ["youtube", "YouTube"]];

function LinkForm({ link, onClose, onSaved }: { link?: PartnerLink; onClose: () => void; onSaved: () => void }) {
  const { adm, notify } = useAdmin();
  const [channel, setChannel] = useState(link?.channelCode ?? "");
  const [label, setLabel] = useState(link?.label ?? "");
  return (
    <FormModal title={link ? "Sửa link" : "Tạo link theo kênh"} onClose={onClose}
      onSubmit={async () => {
        if (link) await adm(`/me/links/${link.id}`, { method: "PATCH", body: { label: label.trim() } });
        else await adm("/me/links", { method: "POST", body: { channelCode: channel.trim().toLowerCase(), label: label.trim() } });
        notify("Đã lưu link");
        onSaved();
      }}>
      {(err) => (
        <>
          {!link && (
            <Field label="Kênh *" error={err.channelCode} hint="Chữ thường, số, _ hoặc -. Mỗi kênh một link.">
              <input value={channel} onChange={(e) => setChannel(e.target.value)} maxLength={30} list="channel-suggest" autoFocus />
              <datalist id="channel-suggest">{SUGGEST.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</datalist>
            </Field>
          )}
          <Field label="Tên gợi nhớ *" error={err.label}><input value={label} onChange={(e) => setLabel(e.target.value)} maxLength={100} placeholder="vd: Fanpage Facebook" /></Field>
        </>
      )}
    </FormModal>
  );
}

export default function LinksPage() {
  const { adm, notify } = useAdmin();
  const { profile } = usePartner();
  const state = useAsync(async (signal) => (await adm<PartnerLink[]>("/me/links", { signal })).data, []);
  const [edit, setEdit] = useState<PartnerLink | "new" | null>(null);

  async function copyUrl(url: string) {
    try { await navigator.clipboard.writeText(url); notify("Đã sao chép link"); } catch { notify(url, "ok"); }
  }
  const copy = (l: PartnerLink) => copyUrl(shareUrl(window.location.origin, l.path));
  async function toggle(l: PartnerLink) {
    try { await adm(`/me/links/${l.id}`, { method: "PATCH", body: { isActive: !l.isActive } }); notify(l.isActive ? "Đã tắt link" : "Đã bật link"); state.reload(); } catch (e) { notify(e instanceof Error ? e.message : "Có lỗi xảy ra", "error"); }
  }

  const links = state.data ?? [];
  return (
    <>
      <div className="ad-head"><h1>Link giới thiệu</h1></div>
      <p className="ad-muted">Khách bấm link của bạn rồi đặt hàng trong thời hạn lưu mã thì đơn được tính hoa hồng cho bạn.</p>
      <ProductLinks code={profile.referralCode} copy={(url) => void copyUrl(url)} />

      <section className="pt-channel-links" aria-labelledby="channel-links-title">
        <div className="ad-head"><h2 id="channel-links-title">Link theo kênh <span className="ad-muted">(không bắt buộc)</span></h2><button className="ad-btn" onClick={() => setEdit("new")}>+ Tạo link theo kênh</button></div>
        <p className="ad-muted">Chỉ cần khi muốn ghi rõ kênh cho một nơi mà hệ thống không tự nhận ra (vd nhóm riêng, website của bạn). Link này đưa khách về trang chủ.</p>
      <ErrorBox error={state.error} onRetry={state.reload} />
      {state.loading && !state.data && <Loading loading />}
      {links.length > 0 && (
        <div className="ad-table-wrap">
          <table className="ad-table">
            <thead><tr><th>Kênh</th><th>Link chia sẻ</th><th>Trạng thái</th><th>Tạo</th><th></th></tr></thead>
            <tbody>
              {links.map((l) => (
                <tr key={l.id}>
                  <td><b>{l.channelCode}</b><div className="ad-muted">{l.label}</div></td>
                  <td style={{ wordBreak: "break-all" }}>{shareUrl(window.location.origin, l.path)}</td>
                  <td>{l.isActive ? <Badge tone="green">Đang bật</Badge> : <Badge>Đã tắt</Badge>}</td>
                  <td>{fmtDate(l.createdAt)}</td>
                  <td className="actions"><div className="ad-row-actions"><button className="ad-btn small primary" onClick={() => void copy(l)}>Sao chép</button><button className="ad-btn small" onClick={() => setEdit(l)}>Sửa</button><button className="ad-btn small" onClick={() => void toggle(l)}>{l.isActive ? "Tắt" : "Bật"}</button></div></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      </section>
      {edit && <LinkForm link={edit === "new" ? undefined : edit} onClose={() => setEdit(null)} onSaved={state.reload} />}
    </>
  );
}
