# Tam Quốc Chí Anh Kiệt Truyện — Vietnamese Edition

Bản phát triển tiếng Việt của dự án phục dựng **三國志英傑傳** (KOEI, 1995, PC DOS) từ [Attiv/yingjiezhuan-web](https://github.com/Attiv/yingjiezhuan-web). Đây là bản không chính thức, đang phát triển trên nhánh `gpt/vi-foundation`; chưa phát hành bản tiếng Việt hoàn chỉnh. Trang chơi trực tuyến trong README gốc là trang của upstream, không phải bản phát hành của fork này.

## Phạm vi hiện tại (CP10)

- Bảo toàn dữ liệu, luật chơi, tài nguyên, hai chế độ chiến đấu và định dạng bản lưu của baseline CP06.
- 1.498 bản ghi dịch theo định danh: 897 văn bản tuyến chính, 334 văn bản phân cảnh, 240 hội thoại/prompt phòng và 27 lựa chọn. Kiểm kê nguồn từ bước 0–2609 và các phân cảnh `orig_c0_*`/`orig_c1_*`, gồm mở đầu và Chương I. Tổng cộng 20 định nghĩa trận đấu thuộc phạm vi này; không đồng nghĩa đã chơi kiểm thử hết 20 trận.
- 749 khóa UI, tên nhân vật, vật phẩm, chiến thuật, mục tiêu trận đấu, mô tả kỹ năng; nội dung chưa dịch giữ nguyên. Không tuyên bố 100% giao diện hoặc toàn chiến dịch.
- Chương II: 1.189/1.189 bản ghi trong phạm vi kịch bản gốc, gồm Quan Độ, Tân Dã, Long Trung và Tào Tháo nam chinh. Tổng cộng 2.687 bản ghi từ mở đầu đến hết Chương II; Chương III–IV vẫn đang phát triển.
- 170 caption và nhãn điều khiển phòng bổ sung từ các chương; ma trận kiểm kê 70 định nghĩa trận và 378 scene chiến đấu được gọi bởi event gốc. Không đồng nghĩa nghiệm thu hoàn tất các trận.
- Font VT323, bố cục tiếng Việt riêng, bộ chọn ngôn ngữ, báo cáo chiến đấu, lưu game, cài đặt, Trainer và WebDAV. Ngôn ngữ gốc vẫn có thể chọn.
- Công cụ kiểm kê bản dịch đối chiếu từng chuỗi nguồn và workflow kiểm thử trình duyệt. Kết quả mới nhất xem tại [Actions](https://github.com/kenthudoan/yingjiezhuan-web/actions/workflows/vi-check.yml).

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
node tools/audit-localization.mjs --strict-opening --strict-section=c2_s0 --strict-section=c2_s1 --strict-section=c2_s2 --strict-section=c2_s3
npm run build
npm run preview -- --port 5274
```

Sau khi cài Chromium Playwright, có thể chạy `tests/vi-browser.mjs`, `tests/vi-settings-browser.mjs`, `tests/vi-opening-routes.mjs` và `tests/vi-prod-offline.mjs` (test production dùng cổng 5274). Xem [tài liệu phát triển](docs/vi-foundation.md), [luật chơi và các khác biệt đã biết](docs/rules.md), [nguồn tài nguyên](docs/assets.md) và README gốc cho các gói APK/Windows/macOS.

## Các cổng nghiệm thu còn lại

Dịch Chương II–IV, cảnh/nhánh phụ, kiểm kê UI còn sót, chữ nhúng trong ảnh; nghiệm thu toàn bộ 70 định nghĩa trận đấu, mobile, Electron/Android, PWA và phát hành. Không công bố bản chính thức khi các cổng nghiệm thu chưa đạt. Giữ nguyên tác quyền tài nguyên, credit upstream và điều kiện sử dụng gốc.
