import { describe, expect, it } from 'vitest';
import { isNewBrowserSession, liveTabs, MemoryStore, rememberKey, startTabSession, TAB_STALE_MS } from './storage';

const ADMIN = 'pv.admin.session';
const CUSTOMER = 'pv.customer.session';

describe('phiên đăng nhập dùng chung giữa các tab', () => {
  it('chỉ coi là mở lại trình duyệt khi không phải tải lại tab và không còn tab nào mở', () => {
    expect(isNewBrowserSession({ reloadedTab: false, otherLiveTabs: 0 })).toBe(true);
    expect(isNewBrowserSession({ reloadedTab: true, otherLiveTabs: 0 })).toBe(false);
    expect(isNewBrowserSession({ reloadedTab: false, otherLiveTabs: 2 })).toBe(false);
  });

  it('bỏ tab quá hạn và dữ liệu hỏng', () => {
    const now = 10 * TAB_STALE_MS;
    expect(liveTabs(JSON.stringify({ a: now - 1000, b: now - TAB_STALE_MS - 1, c: 'x' }), now)).toEqual({ a: now - 1000 });
    expect(liveTabs('{hỏng', now)).toEqual({});
  });

  it('mở tab mới khi tab khác đang mở: giữ phiên, không phải đăng nhập lại', () => {
    const local = new MemoryStore();
    startTabSession(local, new MemoryStore(), () => 1000); // tab đầu tiên, rồi đăng nhập
    local.setItem(ADMIN, 'phiên');
    startTabSession(local, new MemoryStore(), () => 2000);
    expect(local.getItem(ADMIN)).toBe('phiên');
  });

  it('mở lại web sau khi đóng hết tab: bỏ phiên không ghi nhớ, giữ phiên có ghi nhớ', () => {
    const local = new MemoryStore();
    local.setItem(ADMIN, 'phiên quản trị');
    local.setItem(CUSTOMER, 'phiên khách');
    local.setItem(rememberKey(CUSTOMER), '1');
    startTabSession(local, new MemoryStore(), () => 1000 + TAB_STALE_MS * 2);
    expect(local.getItem(ADMIN)).toBeNull();
    expect(local.getItem(CUSTOMER)).toBe('phiên khách');
  });

  it('tải lại chính tab đó (dù là tab duy nhất) vẫn giữ phiên', () => {
    const local = new MemoryStore();
    const session = new MemoryStore();
    startTabSession(local, session, () => 1000);
    local.setItem(ADMIN, 'phiên');
    local.removeItem('pv.auth.tabs'); // rời trang khi tải lại thì tab tự xóa khỏi danh sách
    startTabSession(local, session, () => 2000);
    expect(local.getItem(ADMIN)).toBe('phiên');
  });

  it('chuyển phiên còn trong sessionStorage của bản trước sang nơi lưu chung', () => {
    const local = new MemoryStore();
    const session = new MemoryStore();
    session.setItem('pv.auth.tab', 'cũ');
    session.setItem(ADMIN, 'phiên cũ');
    startTabSession(local, session, () => 1000);
    expect(local.getItem(ADMIN)).toBe('phiên cũ');
    expect(session.getItem(ADMIN)).toBeNull();
  });
});
