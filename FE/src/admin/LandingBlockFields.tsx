import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { fetchCategories, fetchProducts } from "../lib/catalog";
import { isoToVnLocal, vnLocalToIso } from "../lib/countdown";
import { moveItem, type LandingBlock, type LandingTheme } from "../lib/landing";
import { LandingBlockView } from "../components/LandingBlocks";
import type { Category, Product } from "../lib/types";
import { WithFormatGuide } from "./FormatGuide";
import { ImageField } from "./ImageField";
import { IconButton } from "./icons";
import type { LinkOption } from "../lib/admin/linkOptions";
import { LinkField } from "./LinkField";
import { Field, useList } from "./ui";
import { ProductForm } from "./ProductsPage";
import { formatVnd } from "../lib/money";
import { useStockTracking } from "../lib/stockTracking";
import type { AdminCategory, AdminProduct } from "../lib/admin/types";

type Of<T extends LandingBlock["type"]> = Extract<LandingBlock, { type: T }>;
type Props<T extends LandingBlock["type"]> = { block: Of<T>; onChange: (b: Of<T>) => void };

/** Lỗi theo trường của khối đang hiển thị: tra theo đường dẫn ("title", "items[0].label"); trong danh sách mục thì có tiền tố. */
const ErrorsCtx = createContext<{ prefix: string; errorAt: (path: string) => string | undefined }>({ prefix: "", errorAt: () => undefined });
function useError(path: string | undefined): string | undefined {
  const { prefix, errorAt } = useContext(ErrorsCtx);
  return path === undefined ? undefined : errorAt(prefix + path);
}

/** Ô chữ một dòng; xóa hết thì bỏ trường (trường không bắt buộc). `path`: tên trường để hiện lỗi đúng ô. */
function Text({ label, value, onChange, max, hint, placeholder, path }: { label: string; value?: string; onChange: (v: string) => void; max: number; hint?: string; placeholder?: string; path?: string }) {
  const error = useError(path);
  return <Field label={label} hint={hint} error={error}><input value={value ?? ""} maxLength={max} placeholder={placeholder} aria-invalid={error ? true : undefined} onChange={(e) => onChange(e.target.value)} /></Field>;
}
/** Ô văn bản nhiều dòng. guide: kèm bảng "Cách gõ" (trang khách hiển thị tiêu đề nhỏ, danh sách, chữ đậm, link). */
function Area({ label, value, onChange, max, hint, rows = 3, path, guide = false }: { label: string; value?: string; onChange: (v: string) => void; max: number; hint?: string; rows?: number; path?: string; guide?: boolean }) {
  const error = useError(path);
  const field = <Field label={label} hint={hint} error={error}><textarea rows={rows} value={value ?? ""} maxLength={max} aria-invalid={error ? true : undefined} onChange={(e) => onChange(e.target.value)} /></Field>;
  return guide ? <WithFormatGuide>{field}</WithFormatGuide> : field;
}
/** Ảnh của khối, có hiện lỗi máy chủ trả về cho ô ảnh. */
function BlockImage(props: Omit<Parameters<typeof ImageField>[0], "error"> & { path: string }) {
  const { path, ...rest } = props;
  return <ImageField {...rest} error={useError(path)} />;
}

/** Các khối của landing page đang sửa, để ô đích bấm chọn "cuộn tới khối" (#neo). */
export const PageBlocksCtx = createContext<LinkOption[]>([]);

/** Chủ đề màu của trang đang sửa, để xem trước banner đúng màu trong trình chỉnh ảnh. */
export const PageThemeCtx = createContext<LandingTheme>("DEFAULT");
/** Mã landing page đang sửa (null: trang mới chưa lưu), để tạo set quà gắn với trang. */
export const PageIdCtx = createContext<string | null>(null);

/** Ô đích bấm: chọn trang có sẵn, liên hệ, hoặc một khối của chính trang này. */
function LinkInput({ label, path, value, onChange }: { label: string; path: string; value?: string; onChange: (v: string) => void }) {
  return <LinkField label={label} value={value ?? ""} onChange={onChange} error={useError(path)} pageBlocks={useContext(PageBlocksCtx)} />;
}

function HeroFields({ block: b, onChange }: Props<"hero">) {
  const theme = useContext(PageThemeCtx);
  // Xem trước cả banner như trên web (màu chủ đề, chữ, nút) với ảnh đang cắt.
  const preview = (url: string) => <div className="lp-root" data-theme={theme} inert><LandingBlockView block={{ ...b, imageUrl: url }} isFirstHero /></div>;
  return (
    <>
      <div className="ad-grid2">
        <Text label="Nhãn nhỏ" path="eyebrow" value={b.eyebrow} max={60} onChange={(v) => onChange({ ...b, eyebrow: v })} placeholder="Vd Quà Tết 2027" />
        <Text label="Tiêu đề *" path="title" value={b.title} max={150} onChange={(v) => onChange({ ...b, title: v })} />
      </div>
      <Area label="Mô tả" path="text" value={b.text} max={600} onChange={(v) => onChange({ ...b, text: v })} guide />
      <BlockImage path="imageUrl" label="Ảnh" value={b.imageUrl ?? ""} onChange={(v) => onChange({ ...b, imageUrl: v })} maxSide={2400} aspect="3:1" preview={preview}
        hint="Ảnh banner 3:1 (vd 2400×800), hiện trọn ở mọi màn hình. Bên trái phủ màu chủ đề để đặt chữ: chủ thể nên lệch phải." />
      <div className="ad-grid2">
        <Text label="Chữ trên nút" path="ctaLabel" value={b.ctaLabel} max={40} onChange={(v) => onChange({ ...b, ctaLabel: v })} placeholder="Vd Xem bộ quà" />
        <LinkInput label="Đích bấm của nút" path="ctaUrl" value={b.ctaUrl} onChange={(v) => onChange({ ...b, ctaUrl: v })} />
      </div>
      <Text label="Dòng ghi chú dưới nút" path="note" value={b.note} max={100} onChange={(v) => onChange({ ...b, note: v })} placeholder="Vd Bộ quà từ 150.000₫" />
    </>
  );
}

function TextFields({ block: b, onChange }: Props<"text">) {
  return (
    <>
      <Text label="Tiêu đề" path="title" value={b.title} max={150} onChange={(v) => onChange({ ...b, title: v })} />
      <Area label="Nội dung *" path="text" value={b.text} max={3000} rows={6} onChange={(v) => onChange({ ...b, text: v })} guide />
      <BlockImage path="imageUrl" label="Ảnh" value={b.imageUrl ?? ""} onChange={(v) => onChange({ ...b, imageUrl: v })} maxSide={1400} aspect="4:3" />
      {b.imageUrl && (
        <Field label="Vị trí ảnh (máy tính)">
          <select value={b.imageSide ?? "right"} onChange={(e) => onChange({ ...b, imageSide: e.target.value === "left" ? "left" : "right" })}>
            <option value="right">Bên phải</option>
            <option value="left">Bên trái</option>
          </select>
        </Field>
      )}
    </>
  );
}

function LetterFields({ block: b, onChange }: Props<"letter">) {
  return (
    <>
      <div className="ad-grid2">
        <Text label="Nhãn nhỏ" path="eyebrow" value={b.eyebrow} max={60} onChange={(v) => onChange({ ...b, eyebrow: v })} placeholder="Vd Thư ngỏ" />
        <Text label="Tiêu đề" path="title" value={b.title} max={150} onChange={(v) => onChange({ ...b, title: v })} />
      </div>
      <Text label="Lời chào" path="greeting" value={b.greeting} max={120} onChange={(v) => onChange({ ...b, greeting: v })} placeholder="Vd Kính gửi Quý khách," />
      <Area label="Nội dung *" path="text" value={b.text} max={3000} rows={8} onChange={(v) => onChange({ ...b, text: v })} guide />
      <Text label="Chữ ký" path="signature" value={b.signature} max={120} onChange={(v) => onChange({ ...b, signature: v })} placeholder="Vd Phúc Vị Foods" />
    </>
  );
}

/** Tặng ai và Quà doanh nghiệp cùng khuôn: tiêu đề, danh sách, ảnh, nút. */
function PanelFields({ block: b, onChange }: Props<"audience" | "business">) {
  const business = b.type === "business";
  return (
    <>
      <div className="ad-grid2">
        <Text label="Tiêu đề" path="title" value={b.title} max={150} onChange={(v) => onChange({ ...b, title: v })} placeholder={business ? "Vd Quà tặng doanh nghiệp" : "Vd Món quà dành tặng ai"} />
        <Text label="Mô tả" path="text" value={b.text} max={600} onChange={(v) => onChange({ ...b, text: v })} />
      </div>
      <ItemList<(typeof b.items)[number]> items={b.items} max={8} addLabel={business ? "Thêm điểm mạnh" : "Thêm người nhận"} make={() => ({ label: "" })} onChange={(items) => onChange({ ...b, items })}
        render={(it, set) => (
          <div className="ad-grid2">
            <Text label={business ? "Điểm mạnh *" : "Người nhận *"} path="label" value={it.label} max={60} onChange={(v) => set({ ...it, label: v })} placeholder={business ? "Vd Tư vấn theo ngân sách" : "Vd Ông bà, bố mẹ"} />
            <Text label="Mô tả ngắn" path="text" value={it.text} max={200} onChange={(v) => set({ ...it, text: v })} />
          </div>
        )} />
      <BlockImage path="imageUrl" label="Ảnh" value={b.imageUrl ?? ""} onChange={(v) => onChange({ ...b, imageUrl: v })} maxSide={1200} aspect="3:4" hint="Không bắt buộc. Ảnh dọc 3:4." />
      <div className="ad-grid2">
        <Text label="Chữ trên nút" path="ctaLabel" value={b.ctaLabel} max={40} onChange={(v) => onChange({ ...b, ctaLabel: v })} placeholder="Vd Xem bộ quà" />
        <LinkInput label="Đích bấm của nút" path="ctaUrl" value={b.ctaUrl} onChange={(v) => onChange({ ...b, ctaUrl: v })} />
      </div>
    </>
  );
}

function CategoriesFields({ block: b, onChange }: Props<"categories">) {
  const [categories, setCategories] = useState<Category[] | null>(null);
  useEffect(() => {
    const ctl = new AbortController();
    fetchCategories(ctl.signal).then(setCategories).catch(() => setCategories([]));
    return () => ctl.abort();
  }, []);
  const chosen = new Set(b.items.map((it) => it.categorySlug));
  return (
    <>
      <div className="ad-grid2">
        <Text label="Tiêu đề" path="title" value={b.title} max={150} onChange={(v) => onChange({ ...b, title: v })} placeholder="Vd Chọn món quà vừa vặn" />
        <Text label="Mô tả" path="text" value={b.text} max={600} onChange={(v) => onChange({ ...b, text: v })} />
      </div>
      <ItemList<(typeof b.items)[number]> items={b.items} max={8} min={0} addLabel="Thêm danh mục" make={() => ({ categorySlug: "" })} onChange={(items) => onChange({ ...b, items })}
        render={(it, set) => (
          <>
            <div className="ad-grid2">
              <CategoryPick value={it.categorySlug} categories={categories} taken={chosen} onChange={(v) => set({ ...it, categorySlug: v })} />
              <Text label="Mô tả ngắn" path="text" value={it.text} max={200} onChange={(v) => set({ ...it, text: v })} placeholder="Vd Giòn rụm, đậm vị" />
            </div>
            <ImageField label="Ảnh riêng cho thẻ" hint="Để trống: dùng ảnh của danh mục." value={it.imageUrl ?? ""} onChange={(v) => set({ ...it, imageUrl: v })} maxSide={900} aspect="3:4" />
          </>
        )} />
    </>
  );
}

/** Chọn một danh mục có sẵn; danh mục đã chọn ở thẻ khác thì khóa (không chọn trùng). */
function CategoryPick({ value, categories, taken, onChange }: { value: string; categories: Category[] | null; taken: Set<string>; onChange: (v: string) => void }) {
  const error = useError("categorySlug");
  const missing = !!value && categories !== null && !categories.some((c) => c.slug === value);
  return (
    <Field label="Danh mục" error={error} hint={missing ? "Danh mục này đang ẩn hoặc đã xóa, khách sẽ không thấy thẻ này." : undefined}>
      <select value={value} aria-invalid={error ? true : undefined} disabled={categories === null} onChange={(e) => onChange(e.target.value)}>
        <option value="">{categories === null ? "Đang tải danh mục..." : "Chọn danh mục"}</option>
        {missing && <option value={value}>{value}</option>}
        {(categories ?? []).map((c) => <option key={c.id} value={c.slug} disabled={c.slug !== value && taken.has(c.slug)}>{c.name}</option>)}
      </select>
    </Field>
  );
}

/** Chọn sản phẩm bằng ô tìm kiếm (lưu slug, giữ thứ tự) hoặc lấy theo danh mục. */
function ProductsFields({ block: b, onChange }: Props<"products">) {
  const [categories, setCategories] = useState<Category[]>([]);
  const [q, setQ] = useState("");
  const [found, setFound] = useState<Product[]>([]);
  const [searching, setSearching] = useState(false);
  // Tên sản phẩm theo slug để danh sách đã chọn hiện tên thay vì đường dẫn (khối chỉ lưu slug).
  const [names, setNames] = useState<Record<string, string>>({});
  const remember = (items: Product[]) => setNames((m) => ({ ...m, ...Object.fromEntries(items.map((p) => [p.slug, p.name])) }));
  useEffect(() => {
    const ctl = new AbortController();
    fetchCategories(ctl.signal).then(setCategories).catch(() => setCategories([]));
    fetchProducts({ pageSize: 100 }, ctl.signal).then((r) => remember(r.items)).catch(() => undefined);
    return () => ctl.abort();
  }, []);
  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) { setFound([]); return; }
    const ctl = new AbortController();
    const t = window.setTimeout(() => {
      setSearching(true);
      fetchProducts({ q: term, pageSize: 8 }, ctl.signal).then((r) => { setFound(r.items); remember(r.items); }).catch(() => setFound([])).finally(() => setSearching(false));
    }, 300);
    return () => { window.clearTimeout(t); ctl.abort(); };
  }, [q]);
  const slugs = b.productSlugs ?? [];
  const productsError = useError("productSlugs");
  const setSlugs = (next: string[]) => onChange({ ...b, productSlugs: next });
  return (
    <>
      <div className="ad-grid2">
        <Text label="Tiêu đề" path="title" value={b.title} max={150} onChange={(v) => onChange({ ...b, title: v })} />
        <Text label="Mô tả" path="text" value={b.text} max={600} onChange={(v) => onChange({ ...b, text: v })} />
      </div>
      <Field label="Thêm sản phẩm" hint="Gõ ít nhất 2 chữ để tìm. Chỉ sản phẩm đang bán mới hiện cho khách." error={productsError}>
        <input type="search" aria-invalid={productsError ? true : undefined} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tìm theo tên sản phẩm"
          onKeyDown={(e) => { if (e.key === "Enter") e.preventDefault(); /* Enter ở ô tìm không lưu cả trang */ }} />
      </Field>
      {searching && <p className="ad-muted" role="status">Đang tìm...</p>}
      {found.length > 0 && (
        <ul className="ad-lp-picks">
          {found.map((p) => (
            <li key={p.id}>
              <span>{p.name}</span>
              <button type="button" className="ad-btn small" disabled={slugs.includes(p.slug) || slugs.length >= 24} onClick={() => setSlugs([...slugs, p.slug])}>
                {slugs.includes(p.slug) ? "Đã chọn" : "Thêm"}
              </button>
            </li>
          ))}
        </ul>
      )}
      {slugs.length > 0 && (
        <ol className="ad-lp-chosen" aria-label="Sản phẩm đã chọn">
          {slugs.map((s, i) => (
            <li key={s}>
              <span>{names[s] ?? <span className="ad-muted">Sản phẩm đang ẩn hoặc đã ngừng bán</span>}</span>
              <span className="ad-row-actions">
                <IconButton icon="up" label="Lên" disabled={i === 0} onClick={() => setSlugs(moveItem(slugs, i, -1))} />
                <IconButton icon="down" label="Xuống" disabled={i === slugs.length - 1} onClick={() => setSlugs(moveItem(slugs, i, 1))} />
                <IconButton icon="close" label={`Bỏ ${names[s] ?? "sản phẩm này"}`} tone="danger" onClick={() => setSlugs(slugs.filter((x) => x !== s))} />
              </span>
            </li>
          ))}
        </ol>
      )}
      <div className="ad-grid2">
        <Field label="Hoặc lấy theo danh mục" hint={slugs.length ? "Đã chọn sản phẩm cụ thể nên danh mục không dùng." : "Hiện sản phẩm mới nhất của danh mục."}>
          <select value={b.categorySlug ?? ""} onChange={(e) => onChange({ ...b, categorySlug: e.target.value || undefined })}>
            <option value="">Không chọn</option>
            {categories.map((c) => <option key={c.id} value={c.slug}>{c.name}</option>)}
          </select>
        </Field>
        <Field label="Số sản phẩm tối đa" hint="Bỏ trống: hết danh sách đã chọn, hoặc 8 nếu theo danh mục.">
          <input type="number" min={1} max={24} value={b.limit ?? ""} onChange={(e) => onChange({ ...b, limit: e.target.value ? Number(e.target.value) : undefined })} />
        </Field>
      </div>
    </>
  );
}

/** Lỗi trong mục thứ `index` của danh sách: các ô bên trong tra lỗi theo "items[index].<trường>". */
function ItemErrors({ index, children }: { index: number; children: ReactNode }) {
  const parent = useContext(ErrorsCtx);
  return <ErrorsCtx.Provider value={{ prefix: `${parent.prefix}items[${index}].`, errorAt: parent.errorAt }}>{children}</ErrorsCtx.Provider>;
}

/** Danh sách mục (ô dẫn đường, cam kết, cảm nhận): thêm, bớt, đổi thứ tự. */
function ItemList<T>({ items, max, min = 1, onChange, make, render, addLabel }: {
  items: T[]; max: number; /** Số mục ít nhất (không xóa được dưới mức này). */ min?: number; onChange: (items: T[]) => void; make: () => T; render: (item: T, set: (v: T) => void) => ReactNode; addLabel: string;
}) {
  return (
    <div className="ad-lp-items">
      {items.map((it, i) => (
        <fieldset key={i} className="ad-lp-item">
          <legend>Mục {i + 1}</legend>
          <div className="ad-lp-item-actions ad-row-actions">
            <IconButton icon="up" label="Lên" disabled={i === 0} onClick={() => onChange(moveItem(items, i, -1))} />
            <IconButton icon="down" label="Xuống" disabled={i === items.length - 1} onClick={() => onChange(moveItem(items, i, 1))} />
            <IconButton icon="trash" label={`Xóa mục ${i + 1}`} tone="danger" disabled={items.length <= min} onClick={() => onChange(items.filter((_, j) => j !== i))} />
          </div>
          <ItemErrors index={i}>{render(it, (v) => onChange(items.map((x, j) => (j === i ? v : x))))}</ItemErrors>
        </fieldset>
      ))}
      <button type="button" className="ad-btn small" disabled={items.length >= max} onClick={() => onChange([...items, make()])}>+ {addLabel}</button>
    </div>
  );
}

type LinkItem = Extract<LandingBlock, { type: "links" }>["items"][number];

/**
 * Sản phẩm bán của thẻ set quà: chọn sản phẩm có sẵn, hoặc tạo combo mới điền sẵn tên, ảnh của thẻ và gắn với trang này
 * (sản phẩm có ngay trong danh sách Sản phẩm, ẩn theo khi trang tắt). Trang mới phải lưu trước để có mã trang.
 */
function CardProductField({ item, set, products, onCreate }: { item: LinkItem; set: (v: LinkItem) => void; products: AdminProduct[]; onCreate: () => void }) {
  const pageId = useContext(PageIdCtx);
  const known = !item.productSlug || products.some((p) => p.slug === item.productSlug);
  return (
    <Field label="Sản phẩm bán">
      <div className="ad-lp-card-product">
        <select value={item.productSlug ?? ""} onChange={(e) => set({ ...item, productSlug: e.target.value || undefined })}>
          <option value="">Không bán (chỉ xem và nhắn tư vấn)</option>
          {!known && <option value={item.productSlug}>{item.productSlug} (không còn)</option>}
          {products.map((p) => <option key={p.id} value={p.slug}>{p.name} · {formatVnd(p.price)}{p.landingPage ? ` · Landing: ${p.landingPage.title}` : ""}</option>)}
        </select>
        <button type="button" className="ad-btn small" disabled={!pageId} title={pageId ? undefined : "Lưu trang trước"} onClick={onCreate}>+ Tạo sản phẩm từ thẻ này</button>
      </div>
    </Field>
  );
}

function LinksFields({ block: b, onChange }: Props<"links">) {
  const pageId = useContext(PageIdCtx);
  const cards = b.layout === "cards";
  const products = useList<AdminProduct>("/products", { pageSize: 100, sort: "name" });
  const cats = useList<AdminCategory>("/categories", { pageSize: 100, sort: "sortOrder" });
  const showStock = useStockTracking() !== false;
  const [creating, setCreating] = useState<{ item: LinkItem; set: (v: LinkItem) => void } | null>(null);
  return (
    <>
      {creating && pageId && (
        <ProductForm combo categories={cats.data?.items ?? []} showStock={showStock}
          preset={{ name: creating.item.label, imageUrl: creating.item.imageUrl ?? "", landingPageId: pageId }}
          onClose={() => setCreating(null)}
          onSaved={(saved) => { creating.set({ ...creating.item, productSlug: saved.slug }); products.reload(); setCreating(null); }} />
      )}
      <div className="ad-grid2">
        <Text label="Tiêu đề" path="title" value={b.title} max={150} onChange={(v) => onChange({ ...b, title: v })} placeholder="Vd Chọn quà theo ngân sách" />
        <Text label="Mô tả" path="text" value={b.text} max={600} onChange={(v) => onChange({ ...b, text: v })} />
      </div>
      <Field label="Kiểu hiển thị">
        <select value={b.layout ?? "list"} onChange={(e) => onChange({ ...b, layout: e.target.value === "cards" ? "cards" : undefined })}>
          <option value="list">Ô ngang gọn</option>
          <option value="cards">Thẻ lớn có ảnh, nhãn góc và nút</option>
        </select>
      </Field>
      <ItemList<(typeof b.items)[number]> items={b.items} max={8} addLabel="Thêm ô" make={() => ({ label: "", linkUrl: "" })} onChange={(items) => onChange({ ...b, items })}
        render={(it, set) => (
          <>
            <div className="ad-grid2">
              <Text label="Tên ô *" path="label" value={it.label} max={60} onChange={(v) => set({ ...it, label: v })} placeholder="Vd Dưới 100.000₫" />
              <LinkInput label="Đích bấm *" path="linkUrl" value={it.linkUrl} onChange={(v) => set({ ...it, linkUrl: v })} />
            </div>
            <div className="ad-grid2">
              <Text label="Mô tả ngắn" path="text" value={it.text} max={200} onChange={(v) => set({ ...it, text: v })} />
              {b.layout === "cards" && <Text label="Nhãn góc" path="badge" value={it.badge} max={24} onChange={(v) => set({ ...it, badge: v })} placeholder="Vd Bán chạy" />}
            </div>
            {b.layout === "cards" && (
              <Text label="Chữ trên nút" path="ctaLabel" value={it.ctaLabel} max={24} onChange={(v) => set({ ...it, ctaLabel: v })}
                placeholder={/zalo\.me/i.test(it.linkUrl) ? "Để trống: Nhắn Zalo tư vấn" : "Để trống: Xem ngay"} />
            )}
            {cards && <CardProductField item={it} set={set} products={products.data?.items ?? []} onCreate={() => setCreating({ item: it, set })} />}
            {b.layout === "cards"
              ? <ImageField label="Ảnh thẻ" hint="Ảnh vuông 1:1, vd ảnh set quà có sẵn tên và giá." value={it.imageUrl ?? ""} onChange={(v) => set({ ...it, imageUrl: v })} maxSide={1600} aspect="1:1" />
              : <ImageField label="Ảnh nhỏ" value={it.imageUrl ?? ""} onChange={(v) => set({ ...it, imageUrl: v })} maxSide={1600} aspect="1:1" />}
          </>
        )} />
      {b.layout === "cards" && (
        <div className="ad-grid2">
          <LinkInput label="Ô Xem thêm cuối hàng: đích bấm" path="moreUrl" value={b.moreUrl} onChange={(v) => onChange({ ...b, moreUrl: v || undefined })} />
          <Text label="Chữ ô Xem thêm" path="moreLabel" value={b.moreLabel} max={60} onChange={(v) => onChange({ ...b, moreLabel: v })} placeholder="Để trống: Xem thêm lựa chọn khác" />
        </div>
      )}
    </>
  );
}

function FeaturesFields({ block: b, onChange }: Props<"features">) {
  return (
    <>
      <Text label="Tiêu đề" path="title" value={b.title} max={150} onChange={(v) => onChange({ ...b, title: v })} placeholder="Vd Vì sao chọn Phúc Vị" />
      <ItemList<(typeof b.items)[number]> items={b.items} max={8} addLabel="Thêm cam kết" make={() => ({ title: "" })} onChange={(items) => onChange({ ...b, items })}
        render={(it, set) => (
          <div className="ad-grid2">
            <Text label="Cam kết *" path="title" value={it.title} max={80} onChange={(v) => set({ ...it, title: v })} />
            <Text label="Giải thích" path="text" value={it.text} max={300} onChange={(v) => set({ ...it, text: v })} />
          </div>
        )} />
    </>
  );
}

function TestimonialsFields({ block: b, onChange }: Props<"testimonials">) {
  return (
    <>
      <Text label="Tiêu đề" path="title" value={b.title} max={150} onChange={(v) => onChange({ ...b, title: v })} placeholder="Vd Khách hàng nói gì" />
      <ItemList<(typeof b.items)[number]> items={b.items} max={12} addLabel="Thêm cảm nhận" make={() => ({ name: "", text: "" })} onChange={(items) => onChange({ ...b, items })}
        render={(it, set) => (
          <>
            <div className="ad-grid2">
              <Text label="Tên khách *" path="name" value={it.name} max={60} onChange={(v) => set({ ...it, name: v })} />
              <Text label="Mô tả khách" path="role" value={it.role} max={80} onChange={(v) => set({ ...it, role: v })} placeholder="Vd Khách ở Hà Nội" />
            </div>
            <Area label="Cảm nhận *" path="text" value={it.text} max={600} onChange={(v) => set({ ...it, text: v })} />
            <div className="ad-grid2">
              <Field label="Số sao khách chấm">
                <select value={it.rating ?? ""} onChange={(e) => set({ ...it, rating: e.target.value ? Number(e.target.value) : undefined })}>
                  <option value="">Không hiện sao</option>
                  {[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{n} sao</option>)}
                </select>
              </Field>
              <Text label="Món đã mua" path="product" value={it.product} max={80} onChange={(v) => set({ ...it, product: v })} placeholder="Vd Set quà Tết An Khang" />
            </div>
          </>
        )} />
    </>
  );
}

function CountdownFields({ block: b, onChange }: Props<"countdown">) {
  const endsAtError = useError("endsAt");
  return (
    <>
      <div className="ad-grid2">
        <Text label="Nhãn nhỏ" path="eyebrow" value={b.eyebrow} max={60} onChange={(v) => onChange({ ...b, eyebrow: v })} placeholder="Vd Tết Đinh Mùi 2027" />
        <Text label="Tiêu đề *" path="title" value={b.title} max={150} onChange={(v) => onChange({ ...b, title: v })} placeholder="Vd Còn bao lâu nữa là Tết?" />
      </div>
      <Area label="Mô tả" path="text" value={b.text} max={600} onChange={(v) => onChange({ ...b, text: v })} guide />
      <div className="ad-grid2">
        <Field label="Đếm tới lúc (giờ Việt Nam) *" error={endsAtError}>
          <input type="datetime-local" value={isoToVnLocal(b.endsAt)} aria-invalid={endsAtError ? true : undefined} onChange={(e) => onChange({ ...b, endsAt: vnLocalToIso(e.target.value) })} />
        </Field>
        <Text label="Chữ khi hết giờ" path="endedText" value={b.endedText} max={300} onChange={(v) => onChange({ ...b, endedText: v })} placeholder="Để trống thì ẩn khối khi hết giờ" />
      </div>
      <div className="ad-grid2">
        <Text label="Chữ trên nút" path="ctaLabel" value={b.ctaLabel} max={40} onChange={(v) => onChange({ ...b, ctaLabel: v })} placeholder="Vd Đặt quà ngay" />
        <LinkInput label="Đích bấm của nút" path="ctaUrl" value={b.ctaUrl} onChange={(v) => onChange({ ...b, ctaUrl: v })} />
      </div>
    </>
  );
}

function CtaFields({ block: b, onChange }: Props<"cta">) {
  return (
    <>
      <Text label="Tiêu đề *" path="title" value={b.title} max={150} onChange={(v) => onChange({ ...b, title: v })} placeholder="Vd Đặt quà cho doanh nghiệp" />
      <Area label="Mô tả" path="text" value={b.text} max={600} onChange={(v) => onChange({ ...b, text: v })} guide />
      <div className="ad-grid2">
        <Text label="Chữ trên nút *" path="ctaLabel" value={b.ctaLabel} max={40} onChange={(v) => onChange({ ...b, ctaLabel: v })} placeholder="Vd Gọi 0868 506 166" />
        <LinkInput label="Đích bấm của nút *" path="ctaUrl" value={b.ctaUrl} onChange={(v) => onChange({ ...b, ctaUrl: v })} />
      </div>
    </>
  );
}

/** Các ô nhập của một khối, theo loại khối. */
export function BlockFields({ block, onChange, errorAt }: { block: LandingBlock; onChange: (b: LandingBlock) => void; /** Lỗi theo trường trong khối (undefined: không lỗi). */ errorAt?: (path: string) => string | undefined }) {
  return <ErrorsCtx.Provider value={{ prefix: "", errorAt: errorAt ?? (() => undefined) }}><BlockFieldsByType block={block} onChange={onChange} /></ErrorsCtx.Provider>;
}

function BlockFieldsByType({ block, onChange }: { block: LandingBlock; onChange: (b: LandingBlock) => void }) {
  switch (block.type) {
    case "hero": return <HeroFields block={block} onChange={onChange} />;
    case "text": return <TextFields block={block} onChange={onChange} />;
    case "letter": return <LetterFields block={block} onChange={onChange} />;
    case "audience": return <PanelFields block={block} onChange={onChange} />;
    case "business": return <PanelFields block={block} onChange={onChange} />;
    case "categories": return <CategoriesFields block={block} onChange={onChange} />;
    case "products": return <ProductsFields block={block} onChange={onChange} />;
    case "links": return <LinksFields block={block} onChange={onChange} />;
    case "features": return <FeaturesFields block={block} onChange={onChange} />;
    case "testimonials": return <TestimonialsFields block={block} onChange={onChange} />;
    case "countdown": return <CountdownFields block={block} onChange={onChange} />;
    case "cta": return <CtaFields block={block} onChange={onChange} />;
  }
}
