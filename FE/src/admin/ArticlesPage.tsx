import { useState } from "react";
import type { AdminArticle } from "../lib/admin/types";
import { formatArticleDate } from "../lib/news";
import { useAdmin } from "./AdminContext";
import { ImageField } from "./ImageField";
import { IconButton } from "./icons";
import { Badge, ConfirmModal, ErrorBox, Field, FormModal, Loading, Pager, useAction, useList } from "./ui";

function ArticleForm({ article, onClose, onSaved }: { article?: AdminArticle; onClose: () => void; onSaved: () => void }) {
  const { adm, notify } = useAdmin();
  const [f, setF] = useState({
    title: article?.title ?? "", slug: article?.slug ?? "", category: article?.category ?? "", excerpt: article?.excerpt ?? "",
    coverImageUrl: article?.coverImageUrl ?? "", body: article?.body ?? "", isPublished: article?.isPublished ?? true,
  });
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((x) => ({ ...x, [k]: v }));
  return (
    <FormModal title={article ? "Sửa bài viết" : "Thêm bài viết"} wide onClose={onClose}
      onSubmit={async () => {
        const body = {
          title: f.title.trim(), category: f.category.trim(), excerpt: f.excerpt.trim(), coverImageUrl: f.coverImageUrl.trim(),
          body: f.body.trim(), isPublished: f.isPublished, ...(f.slug.trim() ? { slug: f.slug.trim().toLowerCase() } : {}),
        };
        if (article) await adm(`/articles/${article.id}`, { method: "PATCH", body });
        else await adm("/articles", { method: "POST", body });
        notify("Đã lưu");
        onSaved();
      }}>
      {(err) => (
        <>
          <Field label="Tiêu đề *" error={err.title}><input value={f.title} onChange={(e) => set("title", e.target.value)} maxLength={200} autoFocus /></Field>
          <div className="ad-grid2 ad-form-balanced">
            <Field label="Chuyên mục *" error={err.category}><input value={f.category} onChange={(e) => set("category", e.target.value)} maxLength={60} placeholder="Vd Bí quyết vào bếp" /></Field>
            <Field label="Đường dẫn (slug)" error={err.slug} hint="Bỏ trống để tự tạo từ tiêu đề."><input value={f.slug} onChange={(e) => set("slug", e.target.value)} maxLength={120} placeholder="tu-dong-tu-tieu-de" /></Field>
          </div>
          <Field label="Mô tả ngắn *" error={err.excerpt} hint="Hiện ở danh sách bài viết."><textarea rows={2} value={f.excerpt} onChange={(e) => set("excerpt", e.target.value)} maxLength={300} /></Field>
          <ImageField label="Ảnh bìa *" value={f.coverImageUrl} onChange={(v) => set("coverImageUrl", v)} error={err.coverImageUrl} maxSide={1400} aspect="16:9" hint="Ảnh ngang, hiện đầu bài và ở danh sách." />
          <Field label="Nội dung *" error={err.body} hint="Đoạn cách nhau một dòng trống. Dòng bắt đầu bằng ## là tiêu đề phụ; các dòng bắt đầu bằng - là danh sách.">
            <textarea rows={12} value={f.body} onChange={(e) => set("body", e.target.value)} maxLength={20000} placeholder={"Đoạn mở đầu...\n\n## Tiêu đề phụ\nNội dung...\n\n- Ý một\n- Ý hai"} />
          </Field>
          <label className="ad-check"><input type="checkbox" checked={f.isPublished} onChange={(e) => set("isPublished", e.target.checked)} /> Đang đăng (khách thấy)</label>
        </>
      )}
    </FormModal>
  );
}

/** Quản lý bài viết tin tức hiện ở /news; ô tròn trang chủ có thể trỏ tới /news/<đường dẫn bài>. */
export default function ArticlesPage() {
  const { adm } = useAdmin();
  const [page, setPage] = useState(1);
  const list = useList<AdminArticle>("/articles", { page, pageSize: 20, sort: "-createdAt" });
  const [edit, setEdit] = useState<AdminArticle | "new" | null>(null);
  const [del, setDel] = useState<AdminArticle | null>(null);
  const act = useAction(list.reload);
  const items = list.data?.items ?? [];

  return (
    <>
      <div className="ad-head">
        <h1>Bài viết</h1>
        <button className="ad-btn primary" onClick={() => setEdit("new")}>+ Thêm bài viết</button>
      </div>
      <p className="ad-muted">Bài viết hiện ở trang Tin tức của cửa hàng. Muốn đẩy từ ô tròn trang chủ, đặt đích bấm là /news/đường-dẫn-bài.</p>
      <ErrorBox error={list.error} onRetry={list.reload} />
      <Loading loading={list.loading && !list.data} empty={!list.loading && !list.error && items.length === 0} />
      {items.length > 0 && (
        <div className="ad-table-wrap">
          <table className="ad-table">
            <thead><tr><th></th><th>Tiêu đề</th><th>Chuyên mục</th><th>Ngày đăng</th><th>Trạng thái</th><th></th></tr></thead>
            <tbody>
              {items.map((a) => (
                <tr key={a.id}>
                  <td><img className="ad-cat-thumb" src={a.coverImageUrl} alt="" /></td>
                  <td><b>{a.title}</b><div className="ad-muted">/news/{a.slug}</div></td>
                  <td>{a.category}</td>
                  <td>{formatArticleDate(a.publishedAt) || "—"}</td>
                  <td>{a.isPublished ? <Badge tone="green">Đang đăng</Badge> : <Badge>Bản nháp</Badge>}</td>
                  <td className="actions">
                    <div className="ad-row-actions">
                      <IconButton icon="edit" label="Sửa" onClick={() => setEdit(a)} />
                      <IconButton icon={a.isPublished ? "eyeOff" : "eye"} label={a.isPublished ? "Ẩn bài" : "Đăng bài"} disabled={act.busy} onClick={() => void act.run(() => adm(`/articles/${a.id}`, { method: "PATCH", body: { isPublished: !a.isPublished } }), a.isPublished ? "Đã ẩn" : "Đã đăng")} />
                      <IconButton icon="trash" label="Xóa" tone="danger" onClick={() => setDel(a)} />
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Pager meta={list.data?.meta} onPage={setPage} />
      {edit && <ArticleForm article={edit === "new" ? undefined : edit} onClose={() => setEdit(null)} onSaved={list.reload} />}
      {del && (
        <ConfirmModal title={`Xóa: ${del.title}`} danger confirmLabel="Xóa" onClose={() => setDel(null)}
          message="Bài bị xóa hẳn, link cũ sẽ báo không tìm thấy. Nếu chỉ muốn tạm ẩn, hãy dùng nút Ẩn bài."
          onConfirm={async () => { await adm(`/articles/${del.id}`, { method: "DELETE" }); list.reload(); }} />
      )}
    </>
  );
}
