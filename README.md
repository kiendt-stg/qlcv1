# Quản Lý Công Việc VNPT

Hệ thống theo dõi hợp đồng, công nợ, nhắc gia hạn và tính lương đơn giá / hoa hồng VNPT.

## Hướng dẫn đưa web lên GitHub Pages miễn phí

Dự án đã được cấu hình sẵn `base: './'` và quy trình tự động `.github/workflows/deploy.yml`.

1. **Đưa mã nguồn lên GitHub**:
   - Nhấn nút lưu/xuất dự án sang GitHub ngay trên thanh công cụ của Google AI Studio (hoặc tải mã nguồn về và push lên repository GitHub nhánh `main`).
2. **Bật GitHub Pages**:
   - Vào repository trên GitHub → chọn **Settings** → **Pages**.
   - Ở mục **Build and deployment / Source**, chọn **GitHub Actions**.
   - GitHub sẽ tự động chạy workflow **Deploy to GitHub Pages** và cấp đường dẫn web dạng `https://<ten-tai-khoan>.github.io/<ten-repo>/`.
3. **Lưu ý khi dùng Firebase & Google Drive trên tên miền GitHub**:
   - Trong Firebase Console (**Authentication → Settings → Authorized domains**), thêm tên miền `<ten-tai-khoan>.github.io` để đồng bộ dữ liệu ổn định.
   - Nếu dùng sao lưu Google Drive, thêm `https://<ten-tai-khoan>.github.io` vào **Authorized JavaScript origins** của OAuth Client ID.
