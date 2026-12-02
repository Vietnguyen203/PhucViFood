import net from 'node:net';

/** Các service nghiệp vụ, khởi động theo thứ tự này (gateway khởi động sau cùng). */
export const SERVICE_ORDER = ['user', 'affiliate', 'catalog', 'ordering', 'customer', 'tracking'] as const;
export type ServiceName = (typeof SERVICE_ORDER)[number];
export type Ports = Record<ServiceName, number>;

/** Xin hệ điều hành một cổng trống trên 127.0.0.1 (nghe cổng 0 rồi đóng lại). */
function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address() as net.AddressInfo;
      srv.close(() => resolve(port));
    });
  });
}

/**
 * Cổng nội bộ của từng service (chỉ nghe 127.0.0.1).
 * Mặc định xin cổng trống ngẫu nhiên: hosting dùng chung máy với tài khoản khác, và Passenger có thể chạy nhiều bản
 * app cùng lúc, nên cổng cố định dễ bị trùng. Đặt STANDALONE_BASE_PORT để dùng dải cố định (base+1 ... base+6).
 */
export async function servicePorts(env: Record<string, string | undefined> = process.env): Promise<Ports> {
  if (env.STANDALONE_BASE_PORT) {
    const base = Number(env.STANDALONE_BASE_PORT);
    if (!Number.isInteger(base) || base < 1024 || base > 65_000) throw new Error('STANDALONE_BASE_PORT phải là số nguyên từ 1024 đến 65000');
    return Object.fromEntries(SERVICE_ORDER.map((name, i) => [name, base + i + 1])) as Ports;
  }
  const ports: number[] = [];
  while (ports.length < SERVICE_ORDER.length) {
    const p = await freePort();
    if (!ports.includes(p)) ports.push(p);
  }
  return Object.fromEntries(SERVICE_ORDER.map((name, i) => [name, ports[i]])) as Ports;
}

/**
 * Địa chỉ nội bộ giữa các service (USER_URL, CATALOG_URL...) và cho gateway, trỏ về cổng nội bộ.
 * Luôn ghi đè giá trị trong môi trường: khi chạy gộp, service nào cũng ở 127.0.0.1.
 */
export function internalEnv(ports: Ports): Record<string, string> {
  return Object.fromEntries(SERVICE_ORDER.map((name) => [`${name.toUpperCase()}_URL`, `http://127.0.0.1:${ports[name]}/api`]));
}
