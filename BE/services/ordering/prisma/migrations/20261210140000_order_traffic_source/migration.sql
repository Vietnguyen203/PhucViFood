-- Nguồn truy cập của lượt vào web gần nhất trước khi đặt (facebook, google, direct...), để biết đơn của khách tự vào đến từ đâu.
ALTER TABLE "ordering"."orders" ADD COLUMN "traffic_source" TEXT;
