-- Email khách nhập lúc đặt đơn, để thư báo trạng thái đơn không đi theo email mới nhất của hồ sơ khách (đổi được bởi bất kỳ đơn nào cùng SĐT).
ALTER TABLE `orders` ADD COLUMN `ship_email` TEXT NULL AFTER `ship_phone`;
