import fs from 'node:fs';
import path from 'node:path';

/**
 * Trên hosting, cấu hình (địa chỉ database, khóa JWT...) để trong tệp .env cạnh app.js (tạo bằng File Manager, quyền 600),
 * khỏi phải nhập từng biến trong giao diện Node.js App. Biến đã có trong môi trường được ưu tiên hơn tệp.
 * Phải được import ĐẦU TIÊN trong main.ts, trước mọi module đọc process.env.
 */
const file = path.join(__dirname, '.env');
if (fs.existsSync(file)) process.loadEnvFile(file);
