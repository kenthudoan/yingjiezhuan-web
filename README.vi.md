# Tam Quốc Chí Anh Kiệt Truyện — Vietnamese Edition

Bản phát triển tiếng Việt của dự án phục dựng **三國志英傑傳** (KOEI, 1995, PC DOS) từ [Attiv/yingjiezhuan-web](https://github.com/Attiv/yingjiezhuan-web). Đây là bản không chính thức, đang phát triển trên nhánh `gpt/vi-foundation`; chưa phát hành bản tiếng Việt hoàn chỉnh. Trang chơi trực tuyến trong README gốc là trang của upstream, không phải bản phát hành của fork này.

## Phạm vi hiện tại (CP12)

- Bảo toàn dữ liệu, luật chơi, tài nguyên, hai chế độ chiến đấu và định dạng bản lưu của baseline CP06.
- Hoàn thành 5.351 bản ghi bản dịch kịch bản gốc theo định danh và đối chiếu nguồn: mở đầu 158, Chương I 1.340, Chương II 1.189, Chương III 1.826 và Chương IV 838. Bao gồm các phân cảnh, hội thoại phòng, lựa chọn và kết cục thuộc phạm vi kịch bản chạy thực tế.
- Kiểm kê 70 định nghĩa trận đấu và 378 phân cảnh chiến đấu được gọi bởi sự kiện gốc; các bản sao scene không được tham chiếu được thống kê riêng.
- 758 khóa UI, cùng dữ liệu Việt hóa nhân vật, vật phẩm, chiến thuật và các mục tiêu chiến đấu. Đồng bộ tiêu đề 69 trại, thông báo thay đổi mục tiêu và chuyển ngôn ngữ trong hội thoại mà không đổi trạng thái trò chơi.
- 140 ca kiểm thử engine trên 70 trận × hai chế độ, khởi tạo, lượt đầu, lưu mã hóa/khôi phục và đối chiếu diễn biến tiếp theo. Kiểm thử trình duyệt các nhánh Quan Độ, Long Trung và Chương II; chưa đồng nghĩa đã chơi đến thắng hoặc thua mọi trận.
- Font VT323, bố cục tiếng Việt, báo cáo chiến đấu, lưu game, cài đặt, Trainer và WebDAV. Vẫn chọn được nguyên bản chữ phồn thể/giản thể.
- CI kiểm kê bắt buộc toàn chiến dịch, bảo toàn dữ liệu gốc, kiểm thử unit, trình duyệt và production offline. Bản web phát triển chỉ được đóng gói làm artifact nếu toàn bộ bước kiểm thử thành công. Xem [Actions](https://github.com/kenthudoan/yingjiezhuan-web/actions/workflows/vi-check.yml).

## Chạy bản phát triển

```bash
git clone --branch gpt/vi-foundation https://github.com/kenthudoan/yingjiezhuan-web.git
cd yingjiezhuan-web
npm ci
npm run dev -- --port 5273
```

Mở http://127.0.0.1:5273/ → chọn ngôn ngữ ở màn hình tiêu đề hoặc Tùy chọn. Chọn Tiếng Việt (Beta). Dữ liệu game và bản lưu không được dịch trực tiếp.

```bash
npm run typecheck
npm test
node tools/audit-localization.mjs --strict-campaign --strict-opening
npm run build
npm run preview -- --port 5274
```

Sau khi cài Chromium Playwright, có thể chạy `tests/vi-browser.mjs`, `tests/vi-settings-browser.mjs`, `tests/vi-opening-routes.mjs` và `tests/vi-prod-offline.mjs` (test production dùng cổng 5274). Xem [tài liệu phát triển](docs/vi-foundation.md), [luật chơi và các khác biệt đã biết](docs/rules.md), [nguồn tài nguyên](docs/assets.md) và README gốc cho các gói APK/Windows/macOS.

## Các cổng nghiệm thu còn lại

Hiệu đính văn phong và thuật ngữ, kiểm kê UI còn sót và chữ nhúng trong ảnh; nghiệm thu chơi hoàn chỉnh mọi nhánh/trận, kết cục thắng/thua, mobile, Electron/Android, PWA và đóng gói đa nền tảng. Hoàn thành kiểm kê kịch bản không đồng nghĩa hoàn thành nghiệm thu sản phẩm. Không công bố bản chính thức khi các cổng nghiệm thu chưa đạt. Giữ nguyên tác quyền tài nguyên, credit upstream và điều kiện sử dụng gốc.
