import { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useRef, useState, type ReactNode } from "react";
import { useLocation, useNavigate } from "react-router";
import { signedInUserId } from "../lib/account";
import {
  addToCart, cartCount, cartSubtotal, EMPTY_CART, parseCart, removeFromCart, setQuantity, type CartState,
} from "../lib/cart";
import { authStorage, safeStorage } from "../lib/storage";
import { trackEvent } from "../lib/tracking";
import type { Product } from "../lib/types";

/** Giỏ hàng gắn với tài khoản: mỗi tài khoản một giỏ (lưu trên máy), chưa đăng nhập thì không có giỏ. */
const cartKey = (userId: string) => `pv.cart.${userId}`;
const LEGACY_CART_KEY = "pv.cart"; // giỏ khách vãng lai của bản cũ
const store = safeStorage();

type Action =
  | { type: "add"; product: Pick<Product, "id" | "name" | "slug" | "imageUrl" | "unit" | "price">; quantity: number }
  | { type: "set"; productId: string; quantity: number }
  | { type: "remove"; productId: string }
  | { type: "clear" }
  | { type: "replace"; state: CartState };

function reducer(state: CartState, action: Action): CartState {
  switch (action.type) {
    case "add": return addToCart(state, action.product, action.quantity);
    case "set": return setQuantity(state, action.productId, action.quantity);
    case "remove": return removeFromCart(state, action.productId);
    case "clear": return EMPTY_CART;
    case "replace": return action.state;
  }
}

interface CartApi {
  cart: CartState;
  count: number;
  subtotal: number;
  /**
   * Thêm vào giỏ, ghi nhận tương tác cho CTV (nếu khách vào qua link CTV) và mở ngăn kéo giỏ hàng.
   * Chưa đăng nhập thì không thêm mà chuyển sang trang đăng nhập; trả về false.
   */
  add: (product: Pick<Product, "id" | "name" | "slug" | "imageUrl" | "unit" | "price">, quantity?: number) => boolean;
  /** Tab này đã đăng nhập (giỏ hàng chỉ dùng được khi đã đăng nhập). */
  signedIn: boolean;
  setQty: (productId: string, quantity: number) => void;
  remove: (productId: string) => void;
  clear: () => void;
  isOpen: boolean;
  openCart: () => void;
  closeCart: () => void;
}

const CartContext = createContext<CartApi | null>(null);

export function CartProvider({ children }: { children: ReactNode }) {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  // Người đang đăng nhập: đọc lại mỗi lần đổi trang (đăng nhập/đăng xuất diễn ra trong ứng dụng, không tải lại trang).
  const [userId, setUserId] = useState<string | null>(() => signedInUserId(authStorage()));
  useEffect(() => { setUserId(signedInUserId(authStorage())); }, [pathname]);
  useEffect(() => { store.removeItem(LEGACY_CART_KEY); }, []);

  const [cart, dispatch] = useReducer(reducer, undefined, () => (userId ? parseCart(store.getItem(cartKey(userId))) : EMPTY_CART));
  const [isOpen, setOpen] = useState(false);
  // Đổi người dùng (đăng nhập, đăng xuất, tài khoản khác): nạp giỏ của người đó, chưa đăng nhập thì giỏ trống.
  const loadedFor = useRef(userId);
  useEffect(() => {
    if (loadedFor.current === userId) return;
    loadedFor.current = userId;
    dispatch({ type: "replace", state: userId ? parseCart(store.getItem(cartKey(userId))) : EMPTY_CART });
    if (!userId) setOpen(false);
  }, [userId]);

  // Lưu giỏ của người đang đăng nhập mỗi khi đổi, và đồng bộ khi mở nhiều tab (sự kiện storage chỉ bắn ở tab khác).
  useEffect(() => { if (userId && loadedFor.current === userId) store.setItem(cartKey(userId), JSON.stringify(cart)); }, [cart, userId]);
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (userId && e.key === cartKey(userId)) dispatch({ type: "replace", state: parseCart(e.newValue) });
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [userId]);

  const add = useCallback<CartApi["add"]>((product, quantity = 1) => {
    if (!signedInUserId(authStorage())) {
      navigate("/login", { state: { needLogin: true } });
      return false;
    }
    dispatch({ type: "add", product, quantity });
    trackEvent(store, "ADD_TO_CART", product.id);
    setOpen(true);
    return true;
  }, [navigate]);

  const value = useMemo<CartApi>(() => ({
    cart,
    count: cartCount(cart),
    subtotal: cartSubtotal(cart),
    add,
    signedIn: userId !== null,
    setQty: (productId, quantity) => dispatch({ type: "set", productId, quantity }),
    remove: (productId) => dispatch({ type: "remove", productId }),
    clear: () => dispatch({ type: "clear" }),
    isOpen,
    openCart: () => setOpen(true),
    closeCart: () => setOpen(false),
  }), [cart, isOpen, add, userId]);

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart(): CartApi {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error("useCart phải được dùng bên trong CartProvider");
  return ctx;
}
