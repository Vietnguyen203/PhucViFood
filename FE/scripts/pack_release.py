# Nén bản build giao diện (FE/release/phucvi-fe) thành FE/release/phucvi-fe.zip để tải lên hosting cPanel.
# Chạy qua: pnpm hosting:fe (build rồi nén). Đường dẫn trong zip dùng "/" và tệp mang quyền 644 khi giải nén trên Linux.
import os
import sys
import zipfile

sys.stdout.reconfigure(encoding='utf-8')  # console Windows mặc định không in được tiếng Việt

here = os.path.dirname(os.path.abspath(__file__))
root = os.path.join(here, '..', 'release', 'phucvi-fe')
out = os.path.join(here, '..', 'release', 'phucvi-fe.zip')
if os.path.exists(out):
    os.remove(out)
with zipfile.ZipFile(out, 'w', zipfile.ZIP_DEFLATED) as z:
    for d, _, files in os.walk(root):
        for f in files:
            p = os.path.join(d, f)
            zi = zipfile.ZipInfo.from_file(p, os.path.relpath(p, root).replace(os.sep, '/'))
            zi.external_attr = 0o100644 << 16
            zi.compress_type = zipfile.ZIP_DEFLATED
            with open(p, 'rb') as fh:
                z.writestr(zi, fh.read())
names = zipfile.ZipFile(out).namelist()
print(f'Đã nén {len(names)} tệp: {os.path.normpath(out)} ({os.path.getsize(out) / 1e6:.1f} MB)')
