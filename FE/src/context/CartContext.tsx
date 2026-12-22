import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState, type ReactNode } from "react";
import { useLocation } from "react-router";
import { signedInUserId } from "../lib/account";
import {
  addToCart, cartCount, cartSubtotal, EMPTY_CART, mergeCarts, parseCart, removeFromCart, setQuantity, subtractLines, type Addable, type CartLine, type CartState, type ChosenVariant,
} from "../lib/cart";
import { authStorage, safeStorage } from "../lib/storage";
import { trackAddToCart } from "../lib/analytics";
import { trackEvent } from "../lib/tracking";

/**
 * Giỏ hàng lưu trên máy: mỗi tài khoản một giỏ; chưa đăng nhập thì dùng giỏ khách (GUEST_CART_KEY). Đăng nhập thì giỏ khách
 * được gộp vào giỏ của tài khoản rồi xóa, nên đăng xuất xong giỏ trống (máy dùng chung không lộ giỏ của người trước).
 */
const cartKey = (userId: string | null) => (userId ? `pv.cart.${userId}` : GUEST_CART_KEY);
const GUEST_CART_KEY = "pv.cart.guest";
const LEGACY_CART_KEY = "pv.cart"; // giỏ khách vãng lai của bản cũ
const store = safeStorage();

type Action =
  | { type: "add"; product: Addable; quantity: number; variant: ChosenVariant | null }
  | { type: "set"; key: string; quantity: number }
  | { type: "remove"; key: string }
  | { type: "clear" }
  | { type: "ordered"; lines: readonly CartLine[] }
  | { type: "replace"; state: CartState };

function reducer(state: CartState, action: Action): CartState {
  switch (action.type) {
    case "add": return addToCart(state, action.product, action.quantity, action.variant);
    case "set": return setQuantity(state, action.key, action.quantity);
    case "remove": return removeFromCart(state, action.key);
    case "clear": return EMPTY_CART;
    case "ordered": return subtractLines(state, action.lines);
    case "replace": return action.state;
  }
}

interface CartApi {
  cart: CartState;
  count: number;
  subtotal: number;
  /**
   * Thêm vào giỏ (kể cả khi chưa đăng nhập), ghi nhận tương tác cho CTV (nếu khách vào qua link CTV) và mở ngăn kéo giỏ hàng.
   * Trả về true khi đã thêm.
   */
  add: (product: Addable, quantity?: number, variant?: ChosenVariant | null) => boolean;
  /** Tab này đã đăng nhập. */
  signedIn: boolean;
  /** Đọc lại phiên đăng nhập ngay (vd vừa đăng nhập trong khung ở trang thanh toán, không đổi trang): gộp giỏ khách vào giỏ tài khoản. */
  syncUser: () => void;
  /** Trừ các dòng vừa đặt hàng khỏi giỏ (đúng số lượng đã đặt). */
  removeOrdered: (lines: readonly CartLine[]) => void;
  /** `key` là lineKey của dòng (sản phẩm + tổ hợp). */
  setQty: (key: string, quantity: number) => void;
  remove: (key: string) => void;
  clear: () => void;
  isOpen: boolean;
  openCart: () => void;
  closeCart: () => void;
}

const CartContext = createContext<CartApi | null>(null);

export function CartProvider({ children }: { children: ReactNode }) {
  const { pathname, state } = useLocation();
  // Người đang đăng nhập: đọc lại mỗi lần đổi trang (đăng nhập/đăng xuất diễn ra trong ứng dụng, không tải lại trang).
  const [userId, setUserId] = useState<string | null>(() => signedInUserId(authStorage()));
  const syncUser = useCallback(() => setUserId(signedInUserId(authStorage())), []);
  useEffect(() => { syncUser(); }, [pathname, syncUser]);
  useEffect(() => { store.removeItem(LEGACY_CART_KEY); }, []);

  const [cart, dispatch] = useReducer(reducer, undefined, () => parseCart(store.getItem(cartKey(userId))));
  const [isOpen, setOpen] = useState(false);
  // Đổi trang thì đóng hộp thoại giỏ (vd bấm "Xác nhận đặt hàng" sang trang thanh toán); chạy trước khi vẽ nên không nháy.
  // Link cũ /cart chuyển về trang chủ kèm state openCart: mở sẵn hộp thoại.
  useLayoutEffect(() => { setOpen((state as { openCart?: boolean } | null)?.openCart === true); }, [pathname, state]);
  // Đổi người dùng: vừa đăng nhập thì gộp giỏ khách vào giỏ tài khoản (rồi xóa giỏ khách); đăng xuất hay đổi tài khoản thì nạp giỏ tương ứng.
  const loadedFor = useRef(userId);
  // Lượt vẽ vừa đổi người dùng vẫn cầm giỏ cũ: không lưu giỏ đó vào khóa của người mới (lượt sau mới lưu giỏ vừa nạp).
  const skipSave = useRef(false);
  useEffect(() => {
    if (loadedFor.current === userId) return;
    const wasGuest = loadedFor.current === null;
    loadedFor.current = userId;
    skipSave.current = true;
    const own = parseCart(store.getItem(cartKey(userId)));
    if (userId && wasGuest) {
      dispatch({ type: "replace", state: mergeCarts(own, parseCart(store.getItem(GUEST_CART_KEY))) });
      store.removeItem(GUEST_CART_KEY);
    } else {
      dispatch({ type: "replace", state: own });
      if (!userId) setOpen(false);
    }
  }, [userId]);

  // Lưu giỏ mỗi khi đổi, và đồng bộ khi mở nhiều tab (sự kiện storage chỉ bắn ở tab khác).
  useEffect(() => {
    if (skipSave.current) { skipSave.current = false; return; }
    if (loadedFor.current === userId) store.setItem(cartKey(userId), JSON.stringify(cart));
  }, [cart, userId]);
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === cartKey(userId)) dispatch({ type: "replace", state: parseCart(e.newValue) });
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [userId]);

  const add = useCallback<CartApi["add"]>((product, quantity = 1, variant = null) => {
    dispatch({ type: "add", product, quantity, variant });
    trackEvent(store, "ADD_TO_CART", product.id);
    trackAddToCart({ id: product.id, name: product.name, price: variant?.price ?? product.price, quantity, variant: variant?.name });
    setOpen(true);
    return true;
  }, []);

  const value = useMemo<CartApi>(() => ({
    cart,
    count: cartCount(cart),
    subtotal: cartSubtotal(cart),
    add,
    signedIn: userId !== null,
    syncUser,
    removeOrdered: (lines) => dispatch({ type: "ordered", lines }),
    setQty: (key, quantity) => dispatch({ type: "set", key, quantity }),
    remove: (key) => dispatch({ type: "remove", key }),
    clear: () => dispatch({ type: "clear" }),
    isOpen,
    openCart: () => setOpen(true),
    closeCart: () => setOpen(false),
  }), [cart, isOpen, add, userId, syncUser]);

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart(): CartApi {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error("useCart phải được dùng bên trong CartProvider");
  return ctx;
}
