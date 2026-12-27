import { useState, type InputHTMLAttributes } from "react";
import { AdIcon } from "../admin/icons";
import "./password-input.css";

/**
 * Ô nhập mật khẩu kèm nút con mắt để hiện / ẩn chữ đã nhập. Dùng thay cho `<input type="password">`
 * trong các Field (cửa hàng và quản trị); các thuộc tính khác (value, onChange, autoComplete...) truyền thẳng vào ô nhập.
 */
export function PasswordInput({ className, ...props }: Omit<InputHTMLAttributes<HTMLInputElement>, "type">) {
  const [shown, setShown] = useState(false);
  return (
    <span className="pw-field">
      <input {...props} type={shown ? "text" : "password"} className={`pw-input${className ? ` ${className}` : ""}`} />
      <button
        type="button"
        className="pw-toggle"
        aria-label="Hiện mật khẩu"
        aria-pressed={shown}
        title={shown ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
        // Bấm chuột / chạm không lấy mất con trỏ khỏi ô nhập (điện thoại không bị đóng bàn phím); bàn phím vẫn Tab tới được.
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => setShown((v) => !v)}
      >
        <span key={String(shown)} className="t-icon-in"><AdIcon name={shown ? "eyeOff" : "eye"} size={20} /></span>
      </button>
    </span>
  );
}
