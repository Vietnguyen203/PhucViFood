import { useState } from "react";
import { dropIndex } from "../lib/landing";
import { AdIcon, IconButton } from "./icons";

/**
 * Danh sách tên khối để sắp xếp trong "Xem cả trang": kéo thả cả dòng (hoặc nút lên/xuống cho bàn phím, điện thoại), xóa khối phụ,
 * khung xem trước bên cạnh cập nhật theo. Bấm tên khối thì xem trước cuộn tới khối đó.
 */
export function LandingBlockOrder({ names, active, onPick, onMove, canRemove, onRemove }: {
  /** Tên hiển thị từng khối, theo thứ tự trang. */ names: string[];
  active: number | null;
  onPick: (index: number) => void;
  /** Đưa khối từ vị trí from tới vị trí to. */ onMove: (from: number, to: number) => void;
  /** Khối xóa được (khối chính thì không). */ canRemove: (index: number) => boolean;
  /** Xin xóa khối (trang sửa hỏi xác nhận trước). */ onRemove: (index: number) => void;
}) {
  const [from, setFrom] = useState<number | null>(null);
  const [dropAt, setDropAt] = useState<{ index: number; after: boolean } | null>(null);
  const end = () => { setFrom(null); setDropAt(null); };
  const move = (a: number, b: number) => { onMove(a, b); onPick(b); };

  return (
    <ol className="ad-lp-order" aria-label="Thứ tự khối">
      {names.map((name, i) => (
        <li key={i}
          className={`ad-lp-order-item${active === i ? " is-active" : ""}${from === i ? " is-dragging" : ""}${dropAt?.index === i && from !== null && from !== i ? (dropAt.after ? " drop-after" : " drop-before") : ""}`}
          draggable
          onDragStart={(e) => { e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", String(i)); setFrom(i); }}
          onDragOver={(e) => {
            if (from === null) return;
            e.preventDefault();
            e.dataTransfer.dropEffect = "move";
            const r = e.currentTarget.getBoundingClientRect();
            const after = e.clientY > r.top + r.height / 2;
            if (dropAt?.index !== i || dropAt.after !== after) setDropAt({ index: i, after });
          }}
          onDrop={(e) => {
            e.preventDefault();
            if (from !== null && dropAt) { const to = dropIndex(from, dropAt.index, dropAt.after); if (to !== from) move(from, to); }
            end();
          }}
          onDragEnd={end}>
          <span className="ad-lp-grip" aria-hidden="true"><AdIcon name="grip" size={16} /></span>
          <button type="button" className="ad-lp-order-name" onClick={() => onPick(i)}>{i + 1}. {name}</button>
          <span className="ad-row-actions">
            <IconButton icon="up" label={`Đưa ${name} lên`} disabled={i === 0} onClick={() => move(i, i - 1)} />
            <IconButton icon="down" label={`Đưa ${name} xuống`} disabled={i === names.length - 1} onClick={() => move(i, i + 1)} />
            {canRemove(i) && <IconButton icon="trash" label={`Xóa ${name}`} tone="danger" onClick={() => onRemove(i)} />}
          </span>
        </li>
      ))}
    </ol>
  );
}
