# Dọn dữ liệu do các collection Postman tạo ra (chỉ xóa dòng có tiền tố "Postman" hoặc email postman-*@example.com).
# Dùng container MariaDB của docker compose (mặc định: phucvi-mariadb, database phucvi). Chạy: powershell -File BE/postman/cleanup-postman-data.ps1
param([string]$Container = 'phucvi-mariadb', [string]$Database = 'phucvi')

function Invoke-Sql([string]$Sql) {
  # Mật khẩu root lấy từ biến môi trường của chính container, không đi qua dòng lệnh của máy.
  $Sql | docker exec -i $Container sh -c "mariadb -uroot -p`"`$MARIADB_ROOT_PASSWORD`" -N -B $Database"
  if ($LASTEXITCODE -ne 0) { throw "Lệnh SQL lỗi (mã $LASTEXITCODE)" }
}

# 1. affiliate + commission + tracking: CTV test
Invoke-Sql @"
create temporary table _a as select id from affiliates where full_name like 'Postman CTV%';
delete from referral_clicks where affiliate_id in (select id from _a);
delete from tracking_events where affiliate_id in (select id from _a);
delete from visits where affiliate_id in (select id from _a);
delete from adjustments where affiliate_id in (select id from _a);
delete from commissions where affiliate_id in (select id from _a);
delete from payout_requests where affiliate_id in (select id from _a);
delete from payouts where affiliate_id in (select id from _a);
delete from commission_outbox_events where json_value(payload, '`$.payload.affiliateId') in (select id from _a);
delete from affiliate_links where affiliate_id in (select id from _a);
delete from affiliate_outbox_events where aggregate_id in (select id from _a);
delete from affiliates where id in (select id from _a);
"@ | Out-Null

# 2. ordering: đơn của khách test
Invoke-Sql @"
create temporary table _o as select id from orders where ship_name like 'Postman %';
delete from care_notes where order_id in (select id from _o);
delete from order_status_history where order_id in (select id from _o);
delete from order_items where order_id in (select id from _o);
delete from ordering_outbox_events where aggregate_id in (select id from _o);
delete from orders where id in (select id from _o);
"@ | Out-Null

# 3. catalog: sản phẩm, danh mục test
Invoke-Sql @"
create temporary table _p as select id from products where name like 'Postman %';
delete from stock_movements where product_id in (select id from _p);
delete from product_variants where product_id in (select id from _p);
delete from product_combo_items where combo_id in (select id from _p) or product_id in (select id from _p);
delete from catalog_outbox_events where aggregate_id in (select id from _p);
delete from products where id in (select id from _p);
delete from categories where name like 'Postman %';
"@ | Out-Null

# 4. customer: khách test; nhật ký xuất chỉ giữ dòng cũ nhất (của seed)
Invoke-Sql @"
create temporary table _c as select id from customers where full_name like 'Postman %';
delete from customer_outbox_events where aggregate_id in (select id from _c);
delete from customers where id in (select id from _c);
create temporary table _keep as select id from export_logs order by created_at asc limit 1;
delete from export_logs where id not in (select id from _keep);
"@ | Out-Null

# 5. user: tài khoản test
Invoke-Sql @"
create temporary table _u as select id from users where email like 'postman-%@example.com';
delete from refresh_tokens where user_id in (select id from _u);
delete from password_reset_tokens where user_id in (select id from _u);
delete from user_outbox_events where aggregate_id in (select id from _u);
delete from users where id in (select id from _u);
"@ | Out-Null

Write-Host 'Đã dọn dữ liệu Postman. Còn lại:'
Invoke-Sql "select concat('  users: ', (select count(*) from users), ', products: ', (select count(*) from products), ', orders: ', (select count(*) from orders), ', customers: ', (select count(*) from customers), ', affiliates: ', (select count(*) from affiliates));"
