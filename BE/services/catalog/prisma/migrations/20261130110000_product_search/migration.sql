-- Tìm kiếm sản phẩm không phân biệt dấu: "bo" ra "Bò xuyên tiêu".
-- Cột search_text (tên, mã SKU, slug, quy cách, mô tả đã bỏ dấu, viết thường) do trigger giữ nên mọi đường ghi (admin, seed, SQL tay) đều đúng.
-- Bảng ký tự phải khớp foldVietnamese() trong shared-library (utils/fold.ts); test tích hợp kiểm tra hai bên giống nhau.
CREATE FUNCTION "catalog"."fold_vi"(t text) RETURNS text
  LANGUAGE sql IMMUTABLE PARALLEL SAFE
  AS $$ SELECT lower(translate(normalize(coalesce(t, ''), NFC), 'àáạảãâầấậẩẫăằắặẳẵÀÁẠẢÃÂẦẤẬẨẪĂẰẮẶẲẴèéẹẻẽêềếệểễÈÉẸẺẼÊỀẾỆỂỄìíịỉĩÌÍỊỈĨòóọỏõôồốộổỗơờớợởỡÒÓỌỎÕÔỒỐỘỔỖƠỜỚỢỞỠùúụủũưừứựửữÙÚỤỦŨƯỪỨỰỬỮỳýỵỷỹỲÝỴỶỸđĐ', 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaeeeeeeeeeeeeeeeeeeeeeeiiiiiiiiiioooooooooooooooooooooooooooooooooouuuuuuuuuuuuuuuuuuuuuuyyyyyyyyyydd')) $$;

ALTER TABLE "catalog"."products" ADD COLUMN "search_text" TEXT NOT NULL DEFAULT '';

CREATE FUNCTION "catalog"."products_set_search_text"() RETURNS trigger
  LANGUAGE plpgsql
  AS $$
BEGIN
  NEW."search_text" := "catalog"."fold_vi"(concat_ws(' ', NEW."name", NEW."sku", NEW."slug", NEW."unit", NEW."description"));
  RETURN NEW;
END
$$;

CREATE TRIGGER "products_search_text_trg"
  BEFORE INSERT OR UPDATE OF "name", "sku", "slug", "unit", "description" ON "catalog"."products"
  FOR EACH ROW EXECUTE FUNCTION "catalog"."products_set_search_text"();

UPDATE "catalog"."products" SET "search_text" = "catalog"."fold_vi"(concat_ws(' ', "name", "sku", "slug", "unit", "description"));
