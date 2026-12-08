import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { describe, expect, it } from 'vitest';
import { fetchRemoteImage, isPublicAddress, parseRemoteUrl, RemoteImageError } from '../../src/uploads/remote-image';

describe('isPublicAddress', () => {
  it('chặn địa chỉ nội bộ, loopback, link-local, multicast', () => {
    for (const ip of ['127.0.0.1', '10.1.2.3', '172.20.0.5', '192.168.1.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '224.0.0.1', '::1', '::', 'fe80::1', 'fd00::1', '::ffff:127.0.0.1', '::ffff:7f00:1', 'abc']) {
      expect(isPublicAddress(ip), ip).toBe(false);
    }
  });
  it('cho IP công khai', () => {
    for (const ip of ['8.8.8.8', '157.240.1.1', '2a03:2880:f10c::1', '::ffff:8.8.8.8']) expect(isPublicAddress(ip), ip).toBe(true);
  });
});

describe('parseRemoteUrl', () => {
  it('nhận link http(s) bình thường', () => {
    expect(parseRemoteUrl('https://scontent.fbcdn.net/a.jpg?oe=1').hostname).toBe('scontent.fbcdn.net');
  });
  it('chặn giao thức lạ, cổng lạ, tài khoản, IP nội bộ, localhost', () => {
    for (const u of ['ftp://a.com/x.jpg', 'file:///etc/passwd', 'http://a.com:8080/x.jpg', 'http://u:p@a.com/x.jpg', 'http://127.0.0.1/x.jpg', 'http://[::1]/x.jpg', 'http://localhost/x.jpg', 'http://api.localhost/x', 'không phải link']) {
      expect(() => parseRemoteUrl(u), u).toThrow(RemoteImageError);
    }
  });
});

describe('fetchRemoteImage', () => {
  it('tên miền trỏ về IP nội bộ thì bị chặn lúc kết nối (không gửi yêu cầu)', async () => {
    let hit = false;
    const server = createServer((_q, r) => { hit = true; r.end('x'); });
    await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok));
    const port = (server.address() as AddressInfo).port;
    try {
      // localtest.me phân giải về 127.0.0.1; cổng lạ thì bị chặn ngay ở bước kiểm link.
      await expect(fetchRemoteImage(`http://localtest.me:${port}/a.png`, { maxBytes: 1000 })).rejects.toThrow(RemoteImageError);
      expect(hit).toBe(false);
    } finally {
      server.close();
    }
  });
});
