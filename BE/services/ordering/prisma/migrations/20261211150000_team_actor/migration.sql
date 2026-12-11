-- Team kinh doanh được đổi trạng thái đơn của chính team: thêm mã người thao tác TEAM = 4 (ActorTypeCode).
-- Chỉ nới ràng buộc CHECK, không đổi dữ liệu đang có.
ALTER TABLE "ordering"."order_status_history" DROP CONSTRAINT "order_status_history_actor_chk";
ALTER TABLE "ordering"."order_status_history" ADD CONSTRAINT "order_status_history_actor_chk" CHECK ("actor_type" IN (1, 2, 3, 4));
