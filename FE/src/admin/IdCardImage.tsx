import { useEffect, useState } from "react";
import { downloadWithAuth } from "./CustomersPage";
import { useAdmin } from "./AdminContext";

/**
 * Ảnh riêng tư (ảnh CCCD): tải qua API có đăng nhập rồi hiện từ bộ nhớ trình duyệt, vì ảnh không có đường dẫn công khai.
 * `version` đổi thì tải lại (vd sau khi CTV chọn ảnh mới). Bấm ảnh để mở cỡ lớn trong tab mới.
 */
export function IdCardImage({ path, label, version = 0, emptyText = "Chưa có ảnh" }: { path: string; label: string; version?: number; emptyText?: string }) {
  const { auth } = useAdmin();
  const [url, setUrl] = useState<string | null>(null);
  const [state, setState] = useState<"loading" | "ok" | "none">("loading");

  useEffect(() => {
    let alive = true;
    let objectUrl: string | null = null;
    setState("loading");
    downloadWithAuth(auth, path).then(
      ({ blob }) => { if (!alive) return; objectUrl = URL.createObjectURL(blob); setUrl(objectUrl); setState("ok"); },
      () => { if (alive) { setUrl(null); setState("none"); } },
    );
    return () => { alive = false; if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [auth, path, version]);

  return (
    <figure className="ad-idcard">
      {state === "ok" && url ? (
        <a href={url} target="_blank" rel="noopener noreferrer" title="Mở ảnh cỡ lớn"><img src={url} alt={label} /></a>
      ) : (
        <div className="ad-idcard-empty">{state === "loading" ? "Đang tải..." : emptyText}</div>
      )}
      <figcaption>{label}</figcaption>
    </figure>
  );
}
