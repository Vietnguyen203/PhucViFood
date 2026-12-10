-- Vai trò TEAM (5): tài khoản cá nhân của trưởng nhóm bán hàng, admin đổi sang; dùng khu CTV với đủ chức năng như cộng tác viên.
ALTER TABLE "user"."users" DROP CONSTRAINT "users_role_chk";
ALTER TABLE "user"."users" ADD CONSTRAINT "users_role_chk" CHECK ("role" IN (1, 2, 3, 4, 5));
