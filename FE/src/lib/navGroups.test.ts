import { describe, expect, it } from "vitest";
import { activeGroupName, ensureOpen, parseOpenGroups, toggleGroup } from "./navGroups";

const NAV = [
  { group: "Tổng quan", items: [["/admin", "Tổng quan"], ["/admin/reports", "Báo cáo"]] as const },
  { group: "Bán hàng", items: [["/admin/orders", "Đơn hàng"]] as const },
  { group: "Cộng tác viên", items: [["/admin/affiliates", "CTV"], ["/admin/affiliates-x", "Khác"]] as const },
];

describe("activeGroupName", () => {
  it("mục gốc chỉ khớp đúng đường dẫn", () => {
    expect(activeGroupName(NAV, "/admin", "/admin")).toBe("Tổng quan");
    expect(activeGroupName(NAV, "/admin/unknown", "/admin")).toBeNull();
  });
  it("khớp trang con", () => {
    expect(activeGroupName(NAV, "/admin/orders/123", "/admin")).toBe("Bán hàng");
  });
  it("không khớp tiền tố không có dấu /", () => {
    expect(activeGroupName(NAV, "/admin/affiliates-x", "/admin")).toBe("Cộng tác viên");
    expect(activeGroupName(NAV, "/admin/ordersx", "/admin")).toBeNull();
  });
});

describe("parseOpenGroups", () => {
  it("đọc mảng chuỗi, bỏ phần tử lạ", () => {
    expect(parseOpenGroups('["A",1,"B"]')).toEqual(["A", "B"]);
  });
  it("trả null khi chưa có hoặc hỏng", () => {
    expect(parseOpenGroups(null)).toBeNull();
    expect(parseOpenGroups("{")).toBeNull();
    expect(parseOpenGroups('{"a":1}')).toBeNull();
  });
});

describe("toggleGroup / ensureOpen", () => {
  it("đảo trạng thái", () => {
    expect(toggleGroup(["A"], "A")).toEqual([]);
    expect(toggleGroup(["A"], "B")).toEqual(["A", "B"]);
  });
  it("mở nhóm nếu chưa mở, giữ nguyên mảng nếu đã mở", () => {
    const open = ["A"];
    expect(ensureOpen(open, "A")).toBe(open);
    expect(ensureOpen(open, null)).toBe(open);
    expect(ensureOpen(open, "B")).toEqual(["A", "B"]);
  });
});
