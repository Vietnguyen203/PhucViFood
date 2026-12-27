/** Thông báo nhỏ cho khách (Transitions.dev "Toast"): gọi showToast ở bất kỳ đâu, CustomerToasts ở đầu trang hiển thị. */
export interface ToastMessage { id: number; text: string }

type Listener = (t: ToastMessage) => void;
const listeners = new Set<Listener>();
let seq = 0;

export function showToast(text: string): void {
  const t = { id: ++seq, text };
  listeners.forEach((l) => l(t));
}

export function onToast(l: Listener): () => void {
  listeners.add(l);
  return () => { listeners.delete(l); };
}
