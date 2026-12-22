# achievements

Trang thành tích cá nhân: các lời giải tốt nhất (BKS) trên [CVRPLIB](https://galgos.inf.puc-rio.br/cvrplib/en). Dữ liệu tự động từ lịch sử bound của từng instance, không nhập tay. Site tĩnh Astro, deploy lên GitHub Pages (repo public).

## Chạy cục bộ

```bash
npm ci
npm test            # test parser, trạng thái BKS, báo cáo, dữ liệu giao diện
npm run crawl       # tải dữ liệu CVRPLIB vào data/cvrplib (tăng dần; --full để tải lại tất cả)
npm run whoami-check  # liệt kê các reportedBy khớp pattern nhận diện, để kiểm tra không khớp nhầm
npm run dev         # xem trang
```

## Cấu hình

| Việc | Ở đâu |
|---|---|
| Tên, giới thiệu, link, ảnh đại diện | `src/config/profile.ts`, `public/avatar.svg` |
| Bộ instance được crawl (mặc định CVRP: X, AGS, XL; VRPTW: Homberger, XTW; đã bỏ Solomon vì toàn bộ 56 instance đã chứng minh tối ưu) | `src/config/crawl.params.json`, hoặc Actions variable `CRAWL_SETS` |
| Bộ hiển thị, màu nhấn, hình ô | `src/config/modules.ts` |
| Nhận diện account của bạn trên CVRPLIB | `src/config/identity.params.json`, hoặc Actions variables `IDENTITY_*` |

## Tự động hoá (GitHub Actions)

- `update-bks.yml`: mỗi giờ, vào phút thứ 7 (hoặc chạy tay, có tuỳ chọn `full`): crawl, báo cáo thay đổi, mở PR (hoặc commit thẳng `main` nếu variable `AUTO_MERGE=true`), mở Issue nhãn `bks-lost` khi bị vượt BKS, rồi deploy (chỉ khi dữ liệu thật sự đổi; chạy tay thì luôn deploy).
- `deploy.yml`: build và deploy lên GitHub Pages. Chạy sau khi crawl, và khi push mã lên `main`.

### Thiết lập một lần

1. Settings > Actions > General: bật "Allow GitHub Actions to create and approve pull requests".
2. Settings > Pages: ở mục **Build and deployment > Source** chọn **GitHub Actions**.
3. Settings > Secrets and variables > Actions > **Variables** (tuỳ chọn): `AUTO_MERGE`, `CRAWL_SETS`, `IDENTITY_PATTERNS`, `IDENTITY_MATCH_ON`, `IDENTITY_FORCE_MINE`, `IDENTITY_FORCE_NOT_MINE`, `IDENTITY_COUNT_TIES`.
4. Actions > "Cập nhật BKS" > Run workflow, tick `full` (crawl lần đầu khoảng 30 phút).

Trang ở `https://<tài-khoản>.github.io/<tên-repo>/`. Chưa bật Pages thì bước deploy chỉ cảnh báo và bỏ qua, phần crawl và báo cáo vẫn chạy.

Không bao giờ đưa token vào mã, URL remote hay log.

## Cập nhật theo lịch trên máy cá nhân (tuỳ chọn)

Lịch `schedule` của GitHub hay bị trễ hoặc bỏ lỡ nhiều mốc giờ. Có thể chạy crawl ngay trên máy bằng `systemd` timer:

- `scripts/local-update.sh`: kéo `main` mới nhất, crawl, và chỉ khi dữ liệu thật sự đổi thì commit + push lên `main`. Push này kích hoạt `deploy.yml` để dựng lại trang. Script không đọc hay in token; `git push` dùng credential helper đã cấu hình cho repo. Chạy thử không đụng vào repo: `DRY_RUN=1 scripts/local-update.sh`.
- `scripts/install-local-timer.sh`: cài timer ở mức người dùng (`~/.config/systemd/user/`, không cần sudo), chạy mỗi 10 phút, `Persistent=true` nên máy bật lại sẽ chạy bù ngay. Gỡ: `scripts/install-local-timer.sh uninstall`.
- Xem log: `journalctl --user -u achievements-update -n 50 --no-pager`. Chạy ngay: `systemctl --user start achievements-update.service`.
- Giữ lịch của GitHub làm dự phòng khi máy tắt. Hai bên cùng chạy không hại vì crawl chỉ ghi file khi nội dung đổi.
