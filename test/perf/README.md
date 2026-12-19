# Test hiệu năng (k6)

`api-read.js` đăng nhập một lần, rồi gọi 5 API: `auth/me`, danh sách workspace, tổng quan workspace, danh sách trang, tìm kiếm. `api-read.js` chỉ đọc, không gọi AI.

Thêm `-PageId` và `-DatabaseId` thì `api-read.js` gọi thêm 5 API mở page và mở database: `page/:id`, `pageBlock/page/:id`, `databases/:id`, `databases/:id/views`, `databases/:id/rows`. Mỗi vòng gọi 5 API cũ một lần và 5 API này hai lần (15 request, 2/3 là nội dung). Tỉ lệ này là giả định, không lấy từ số liệu người dùng.

| `PROFILE` | Tải | Dùng để |
|---|---|---|
| `load` | 0 → 20 VU trong 1 phút, giữ 3 phút, giảm 30 giây | Kiểm p95 < 500 ms và lỗi < 1% |
| `limit` | 100, 200, 300, 400, 600, 800 request/giây, mỗi mức 1 phút | Tìm mức tải một server chịu được |
| `ai` | 1 VU, 42 thao tác viết (6 loại × 7 đoạn văn), lần lượt | KPI K6: p95 ≤ 10 giây, thành công ≥ 95% |

Hai script dùng chung `common.js`: `load` và `limit` chạy `api-read.js`, `ai` chạy `ai-write.js`.

`limit` tự dừng khi p95 của một mức vượt 3 giây hoặc tổng tỉ lệ lỗi vượt 5%. Nó có thể làm server chậm, nên chỉ chạy lúc không ai dùng.

## Chạy

Cần Docker và một tài khoản có ít nhất một workspace. Trong PowerShell:

```powershell
.\test\perf\run.ps1 -Mode load
```

Đo cả nội dung page và database (id lấy từ địa chỉ `/page/<id>` và `/database/<id>` trên web):

```powershell
.\test\perf\run.ps1 -Mode load -PageId <id page> -DatabaseId <id database>
```

Chọn page nhiều block và database nhiều dòng, vì API trả hết dòng một lần. Lượt đo in ra số block và số dòng; ghi kèm hai số đó với kết quả. Kết quả lưu thành `load-content-…json`. Không so trực tiếp số request/giây với lượt không có nội dung.

Đổi `-Mode` thành `limit` hoặc `ai` để chạy kịch bản khác. Lệnh hỏi email và mật khẩu, không lưu vào file hay lịch sử lệnh. Đổi server bằng `-BaseUrl`.

## Đo KPI K6 (`-Mode ai`)

1. Start máy AI, chạy `ai-staging.sh load-models`, rồi `ai-staging.sh status` phải báo `Health: ok`.
2. Dùng tài khoản test, vì script lấy workspace đầu tiên của tài khoản: mỗi thao tác tạo một cuộc trò chuyện và một bản nháp thật. Script tự lưu trữ cuộc trò chuyện, không áp dụng bản nháp.
3. Chạy `.\test\perf\run.ps1 -Mode ai`. Thao tác đầu tiên chỉ để làm nóng, không tính vào kết quả.
4. Xem `ai_write_duration` (p95 chung và từng loại) và `ai_write_succeeded`.

Thời gian tính từ lúc gửi request tới khi nhận đủ kết quả, gồm cả thao tác thất bại. Test dừng sau 12 phút vì access token hết hạn sau 15 phút; `count` dưới 42 nghĩa là chưa đủ mẫu.

## Đọc kết quả

- `PASS` / `FAIL`: ngưỡng của dòng đó đạt hay không.
- `http_req_duration{endpoint:…}`: thời gian phản hồi từng API, tính bằng ms.
- `rate_limited` khác 0: đã chạm rate limit theo IP, lượt đo không dùng được.
- `http_reqs{scenario:…}` là `FAIL count=0` (`limit`): mức đó chưa chạy vì test đã dừng trước, bỏ qua số 0 của nó.
- `dropped_iterations` khác 0 (`limit`): máy chạy k6 không tạo đủ tải đã đặt.
- File JSON đầy đủ nằm ở `test/perf/results/`, không commit.

Số đo gồm cả độ trễ mạng từ máy chạy k6 tới server. Muốn đo riêng server thì chạy từ AWS CloudShell cùng region: tải `api-read.js` và `common.js` lên, đặt bốn biến `BASE_URL`, `PROFILE`, `K6_EMAIL`, `K6_PASSWORD`, rồi chạy lệnh `docker run` trong `run.ps1` (thay `${PSScriptRoot}` bằng `$PWD`, thư mục `results/` phải cho ghi).
