-- Vai trò SUPPORT (4): nhân viên CSKH, vào khu quản trị nhưng chỉ xem đơn hàng và khách hàng.
ALTER TABLE "user"."users" DROP CONSTRAINT "users_role_chk";
ALTER TABLE "user"."users" ADD CONSTRAINT "users_role_chk" CHECK ("role" IN (1, 2, 3, 4));
