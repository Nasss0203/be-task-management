# Taskmanly · Backend (NestJS)

Backend của Taskmanly, nền tảng quản lý nội dung, công việc và dữ liệu theo mô hình Workspace → Page → Block → Database. Kho này giữ toàn bộ quy tắc nghiệp vụ: xác thực, phân quyền, nội dung, thanh toán, tích hợp bên ngoài và điều phối AI. Web người dùng, web quản trị và dịch vụ AI chỉ gọi vào đây, không tự truy cập cơ sở dữ liệu.

| Kho | Vai trò |
|---|---|
| **be-task-management** (kho này) | REST API, realtime (Socket.IO), job nền, migration |
| [fe-task-management](https://github.com/Nasss0203/fe-task-management) | Web người dùng (Next.js) |
| [admin-task](https://github.com/Nasss0203/admin-task) | Web quản trị (Vite + React) |
| [ai-taskmanly](https://github.com/Nasss0203/ai-taskmanly) | Dịch vụ AI nội bộ (FastAPI + Ollama/Gemini) |

**Môi trường đang chạy:** API `https://dwj791jjp4bw4.cloudfront.net/api/v1` ([health check](https://dwj791jjp4bw4.cloudfront.net/api/v1/health)) · web người dùng https://taskmanly-staging.vercel.app · web quản trị https://admin-task-gamma.vercel.app

## Mục lục

1. [Kiến trúc hệ thống](#1-kiến-trúc-hệ-thống)
2. [Kiến trúc mã nguồn](#2-kiến-trúc-mã-nguồn)
3. [Các module](#3-các-module)
4. [Công nghệ](#4-công-nghệ)
5. [Chạy trên máy](#5-chạy-trên-máy)
6. [Migration và cơ sở dữ liệu](#6-migration-và-cơ-sở-dữ-liệu)
7. [Kiểm thử và chất lượng mã](#7-kiểm-thử-và-chất-lượng-mã)
8. [CI/CD và triển khai](#8-cicd-và-triển-khai)

## 1. Kiến trúc hệ thống

```mermaid
flowchart LR
    U[Người dùng] --> FE[Web người dùng<br/>Next.js · Vercel]
    A[Quản trị viên] --> AD[Web quản trị<br/>Vite React · Vercel]
    FE -- REST /api/v1 + Socket.IO --> BE
    AD -- REST /api/v1 + Socket.IO --> BE
    subgraph AWS["AWS · ap-southeast-1"]
        BE[Backend NestJS<br/>Auto Scaling EC2]
        BE --> PG[(PostgreSQL 18<br/>RDS)]
        BE --> R[(Redis<br/>ElastiCache)]
        BE --> S3[(Amazon S3)]
        BE -- HTTP nội bộ + token --> AI[Dịch vụ AI<br/>FastAPI + Ollama · EC2 GPU]
    end
    AI -. chỉ tạo nội dung trang .-> GM[Gemini API]
    BE <--> ST[Stripe]
    BE <--> GG[Google OAuth, Calendar]
    BE <--> SL[Slack]
    BE --> SMTP[SMTP]
```

- **Backend là nguồn sự thật.** Mọi kiểm tra quyền và quy tắc nghiệp vụ nằm ở đây. Dịch vụ AI không kết nối cơ sở dữ liệu; backend chỉ gửi phần nội dung cần cho một tác vụ AI và tự áp dụng kết quả sau khi kiểm quyền.
- **Redis** dùng cho hàng đợi BullMQ, giới hạn tần suất gọi API và adapter Socket.IO để nhiều server cùng phát sự kiện realtime.
- **Job nền** (BullMQ): hết hạn gói, render ảnh template, gửi Slack, đồng bộ lịch, xuất workspace ra zip.
- **Outbox:** sự kiện cần gửi ra ngoài (email, thông báo) được ghi vào bảng outbox trong cùng transaction với dữ liệu, rồi một worker gửi sau. Không gọi dịch vụ ngoài khi đang giữ transaction.

Hạ tầng production:

![Kiến trúc triển khai Taskmanly trên AWS](assets/aws-deployment.png)

## 2. Kiến trúc mã nguồn

Backend là một **modular monolith**: một tiến trình NestJS gồm 23 module nghiệp vụ, mỗi module tự quản dữ liệu của mình và chỉ gọi module khác qua port (interface) đã export.

```text
src/
├── main.ts              # khởi động: helmet, CORS, cookie, prefix /api, version v1
├── app.module.ts        # gom các module
├── common/              # guard, decorator, filter, interceptor, phân trang, cấu hình dùng chung
├── shared/              # hạ tầng dùng chung: outbox, queue, realtime gateway, rate limit, storage, mã hoá token
├── database/            # data-source, danh sách entity, migration, baseline, seed
├── config/, log/, types/, utils/
└── modules/<tên-module>/
    ├── domain/          # entity, aggregate, quy tắc nghiệp vụ thuần, interface repository
    ├── application/     # commands/ (ghi) và queries/ (đọc) kèm handler, dto, ports, services
    ├── infrastructure/  # TypeORM repository và reader, provider bên ngoài (Stripe, S3, Slack…), queue
    ├── presentation/    # controller HTTP
    └── <tên>.module.ts  # khai báo DI, export port cho module khác
```

**Hướng phụ thuộc:** `presentation → application → domain`, còn `infrastructure` hiện thực các interface của `domain` và `application`. Domain không import NestJS hay TypeORM.

**Tách đọc và ghi:** thao tác ghi đi qua command handler (mở transaction qua `TypeOrmUnitOfWork`, kiểm quy tắc trong aggregate, lưu repository). Thao tác đọc đi qua query handler dùng reader truy vấn thẳng, không nạp aggregate.

**Xử lý chung cho mọi request:**

| Thành phần | Vị trí | Việc làm |
|---|---|---|
| `JwtAuthGuard` | `src/common/guard/` | Xác thực access token; route mở dùng `@Public()` |
| `PermissionGuard`, `SystemRoleGuard` | `src/common/guard/` | Kiểm quyền theo workspace, teamspace, trang (`@RequirePermissions`) và vai trò hệ thống (`@RequireSystemRoles`) |
| `RateLimitGuard` | `src/common/guard/` | Giới hạn tần suất theo preset, đếm trên Redis |
| `TransformInterceptor` | `src/common/interceptor/` | Bọc response thành `{ statusCode, message, data }` |
| `HttpExceptionFilter` | `src/common/filter/` | Trả lỗi theo một định dạng, kèm mã lỗi trong `ErrorCode` |

**Phân quyền** có ba tầng: vai trò hệ thống (người dùng, quản trị viên, quản trị viên cấp cao), vai trò trong workspace và vai trò riêng trong teamspace. Chủ workspace vào teamspace chỉ có quyền thành viên nếu không được cấp thêm.

## 3. Các module

374 endpoint (đếm theo decorator `@Get/@Post/@Put/@Patch/@Delete` trong các file `*.controller.ts`, gồm 1 endpoint ở `app.controller.ts`).

| Nhóm | Module | Endpoint | Chức năng |
|---|---|---:|---|
| Tài khoản | `identity` | 20 | Đăng ký, xác minh email, đăng nhập bằng mật khẩu hoặc Google, access token và refresh token trong cookie HttpOnly, hồ sơ người dùng, tài khoản quản trị viên riêng |
| | `permission` | 0 | Tính quyền hiệu lực theo vai trò; các module khác gọi qua port |
| Không gian làm việc | `workspace` | 28 | Workspace, thành viên, lời mời, giới hạn số workspace của gói Free |
| | `teamspace` | 26 | Teamspace, thành viên và vai trò trong teamspace |
| Nội dung | `content` | 76 | Trang, cây trang, block, chia sẻ bằng link, yêu cầu quyền xem/sửa, nhập CSV thành trang (có chạy thử), xuất bản trang ra subdomain công khai |
| | `database` | 35 | Database dạng bảng: thuộc tính, hàng, giá trị ô |
| | `attachment` | 8 | Tải tệp lên S3, tải về bằng presigned URL |
| | `comments` | 10 | Bình luận trên trang và block |
| | `mentions` | 1 | Nhắc tên (mention) trong nội dung và bình luận |
| | `activity` | 5 | Lịch sử thay đổi của trang |
| | `notifications` | 4 | Thông báo trong ứng dụng, đẩy realtime |
| | `workspace-export` | 3 | Xuất cả workspace ra tệp zip chạy nền, link hết hạn tự xoá |
| Template | `template` | 16 | Lưu trang thành template, dùng template, render ảnh xem trước bằng Playwright |
| | `marketplace` | 31 | Hồ sơ creator, đăng bán template, danh mục, mua template, hoa hồng nền tảng, thống kê cho creator |
| Thanh toán | `billing` | 12 | Gói, đăng ký, đơn thanh toán, quyền lợi theo gói, job hết hạn gói |
| | `payment` | 0 | Adapter cổng thanh toán Stripe dùng chung cho billing và marketplace |
| | `stripe-webhook` | 1 | Nhận webhook Stripe, kiểm chữ ký, mỗi sự kiện chỉ xử lý một lần |
| Tích hợp | `calendar-sync` | 7 | Đồng bộ ngày trong database với Google Calendar, feed lịch |
| | `slack-integration` | 8 | Kết nối Slack bằng OAuth, gửi thông báo sang Slack, nhận tương tác từ Slack |
| | `mail` | 1 | Gửi email qua SMTP bằng template Handlebars |
| AI | `ai_assistant` | 16 | Hỏi AI, tạo và sửa trang bằng bản nháp có xem trước, xác nhận và hoàn tác, lịch sử chat, giới hạn lượt gọi mỗi ngày; gọi dịch vụ `ai-taskmanly` |
| Quản trị | `admin` | 63 | API của web quản trị: người dùng, workspace, gói và thanh toán, site công khai, template, nhật ký thao tác, mời quản trị viên |
| Vận hành | `health` | 2 | `GET /api/v1/health` trả 200 khi PostgreSQL và Redis đều phản hồi, 503 nếu một trong hai lỗi hoặc quá 2 giây |

Đếm lại số endpoint tại thư mục gốc của kho:

```bash
grep -rhoE "@(Get|Post|Put|Patch|Delete)\(" src --include=*.controller.ts | wc -l
```

## 4. Công nghệ

| Lĩnh vực | Thư viện |
|---|---|
| Nền tảng | Node.js 22, NestJS 11, TypeScript |
| Dữ liệu | PostgreSQL 18, TypeORM (`synchronize: false`, chỉ dùng migration) |
| Hàng đợi, cache | Redis, BullMQ, `@nest-lab/throttler-storage-redis` |
| Realtime | Socket.IO với `@socket.io/redis-adapter` |
| Xác thực | Passport (local, JWT, Google OAuth 2.0), bcrypt |
| Thanh toán | Stripe Checkout và webhook |
| Lưu trữ | Amazon S3 (`@aws-sdk/client-s3`) |
| Khác | Nodemailer, Handlebars, Playwright (render ảnh template), archiver (xuất zip), csv-parse, helmet, Winston |

## 5. Chạy trên máy

**Cần có:** Node.js 22, PostgreSQL 18, Redis 7 (cổng 6379), tuỳ chọn Stripe CLI và dịch vụ AI chạy ở cổng 8000.

```bash
npm install                       # đồng thời đăng ký merge driver cho manifest migration
cp .env.example .env              # rồi điền giá trị
npm run migration:run
npm run seed:billing
npm run seed:template-categories
npm run seed:super-admin
npm run start:dev                 # http://localhost:<PORT>/api/v1
```

`npm run dev` chạy backend cùng `stripe listen` để nhận webhook thanh toán trên máy.

**Biến môi trường chính** (đủ danh sách trong `.env.example`; không commit `.env`):

| Nhóm | Biến |
|---|---|
| Ứng dụng | `PORT`, `CLIENT_URL`, `FRONTEND_URL`, `ADMIN_CLIENT_URL`, `PUBLIC_SITE_DOMAIN`, `ADMIN_ACCOUNT_DOMAIN`, `SHARE_LINK_SECRET` |
| Cơ sở dữ liệu | `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME` |
| Redis | `REDIS_HOST`, `REDIS_PORT` (mặc định `127.0.0.1:6379`, không có trong `.env.example`) |
| Xác thực | `JWT_ACCESS_TOKEN_SECRET`, `JWT_ACCESS_EXPIRES_IN`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_CALLBACK_URL` |
| Quản trị viên đầu tiên | `SUPER_ADMIN_EMAIL`, `SUPER_ADMIN_USERNAME`, `SUPER_ADMIN_PASSWORD` |
| Email | `HOST_EMAIL`, `PORT_EMAIL`, `USER_EMAIL`, `PASSWORD_EMAIL`, `FROM_EMAIL`, `OUTBOX_*` |
| Lưu trữ | `AWS_REGION`, `AWS_S3_BUCKET`, `AWS_S3_PUBLIC_BASE_URL` |
| Tích hợp | `GOOGLE_CALENDAR_REDIRECT_URI`, `SLACK_*`, `TOKEN_ENCRYPTION_KEY` (mã hoá token OAuth lưu trong DB) |
| AI | `AI_SERVICE_BASE_URL`, `AI_SERVICE_TIMEOUT_MS`, `AI_INTERNAL_TOKEN` (trùng với dịch vụ AI), `AI_GEMINI_DAILY_CALLS_PER_USER` |

## 6. Migration và cơ sở dữ liệu

### Tạo và chạy migration

Thêm hoặc sửa entity, khai báo một lần trong `src/database/entities.ts`, rồi chạy:

```bash
npm run migration:generate
npm run migration:run
```

- `migration:generate` so metadata của entity với schema PostgreSQL hiện tại và sinh một migration có timestamp trong `src/database/migrations`. Không bao giờ sinh migration rỗng. Trên database localhost, lệnh tự chạy các migration đang chờ trước (ví dụ migration của người khác sau khi merge).
- `migration:run` chạy các migration đang chờ theo thứ tự timestamp, mỗi migration một transaction, lịch sử lưu ở bảng `migrations`.
- Cả hai lệnh kiểm lịch sử baseline và tính toàn vẹn của các migration đã duyệt (hash trong `src/database/migration-review-manifest.json`).
- `DROP TABLE`, `DROP COLUMN`, đổi kiểu dữ liệu nguy hiểm và các thao tác làm mất dữ liệu bị chặn, trừ khi đặt rõ `MIGRATION_ALLOW_DESTRUCTIVE=1` lúc sinh.
- Đọc lại SQL trong `up()` và `down()` trước khi commit. Không sửa migration đã chạy. Không chạy Prettier hay `eslint --fix` trên migration vì nội dung của chúng được băm.

### Dựng lại database trên máy từ baseline

Nếu `migration:run` báo thiếu hoặc thừa migration trước baseline, database đó được dựng từ lịch sử khác và không migrate an toàn được. Giữ nó làm bản sao lưu và tạo database mới (cần PostgreSQL 18 và `psql`). Trong Git Bash:

```bash
"C:/Program Files/PostgreSQL/18/bin/psql.exe" -U postgres -h localhost -c "CREATE DATABASE task_manly_v2_local OWNER your_db_user"
DB_NAME=task_manly_v2_local BASELINE_BOOTSTRAP_CONFIRM=EMPTY_DATABASE npm run baseline:bootstrap -- --expect-host=localhost --expect-port=5432 --expect-database=task_manly_v2_local --apply
```

Sau đó đặt `DB_NAME=task_manly_v2_local` trong `.env`, chạy `migration:run` và ba lệnh seed ở mục 5.

Test tích hợp PostgreSQL dùng một database rỗng riêng, tên đặt trong `MIGRATION_TEST_DB_NAME` (phải kết thúc bằng `_test`):

```powershell
$env:MIGRATION_TEST_DB_NAME = 'taskmanly_marketplace_test'
npm test -- --runInBand src/database/local-migration.spec.ts
```

### Khởi tạo database trống trên server

Chỉ chạy một lần cho database mới, thay `your_db_name` bằng giá trị `DB_NAME`:

```bash
docker compose -f docker-compose.prod.yml run --rm -e BASELINE_BOOTSTRAP_CONFIRM=EMPTY_DATABASE tools npm run db:init -- --expect-host=postgres --expect-port=5432 --expect-database=your_db_name --apply
```

Không có `--apply` thì lệnh chỉ kiểm tra. `db:init` áp baseline, kiểm database không có dữ liệu và chưa có lịch sử migration, rồi chạy migration và seed. Lệnh từ chối database không rỗng và không bao giờ xoá dữ liệu.

Các lệnh `migration:audit`, `migration:check`, `baseline:static`, `baseline:verify` dùng cho CI và kiểm tra sâu hơn khi cần.

## 7. Kiểm thử và chất lượng mã

```bash
npm test                 # Jest: unit và integration (file *.spec.ts cạnh mã nguồn)
npm run test:cov         # kèm độ phủ, xuất ra coverage/
npm run test:e2e         # test/jest-e2e.json
npm run lint:check       # ESLint, không sửa file
npx tsc --noEmit         # kiểm kiểu
bash deploy/prod/tests/run.sh   # test script triển khai với lệnh aws giả
```

- Test hiệu năng bằng k6 nằm ở `test/perf/`.
- Lỗi lint cũ được ghi trong `eslint-suppressions.json`; CI chặn lỗi mới.
- Phân tích tĩnh trên SonarQube Cloud (`sonar-project.properties`).

## 8. CI/CD và triển khai

Workflow `.github/workflows/ci.yml`:

| Job | Chạy khi | Việc làm |
|---|---|---|
| `verify` | Push lên `main`, `feat/database-row`, `develop-v2`, tag `v*.*.*`; pull request vào `main`, `develop-v2` | Lint, kiểm kiểu (cả test), build, unit test trên PostgreSQL 18, test script triển khai, `npm audit` |
| `sonar` | Sau `verify`, bỏ qua khi chạy theo tag | Gửi độ phủ lên SonarQube Cloud |
| `docker` | Cùng lúc với `verify` | Build image runtime và image tools |
| `database` | Cùng lúc với `verify` | Dựng một PostgreSQL 18 trống bằng `db:init`, kiểm không chạy lại được lần hai và không còn migration chờ |
| `push-images` | Tag `vX.Y.Z` trên `main`, sau khi CI xanh | Đẩy `back-task:<sha>` và `back-task:tools-<sha>` lên ECR, gắn thêm tag phiên bản |
| `deploy-production` | Sau `push-images` | Đếm migration đang chờ qua SSM (`TaskmanlyProdMigrate`); nếu có thì chụp snapshot RDS rồi chạy; sau đó tạo launch template mới và thay server (Instance refresh). Server mới lỗi thì tự quay về bản cũ; database không quay lại |

`.github/workflows/nft.yml` chạy tay quét bảo mật OWASP ZAP (passive) trên môi trường đang chạy.

**Phát hành một phiên bản:**

```bash
git tag vX.Y.Z origin/main
git push origin vX.Y.Z
```

Branch push và pull request chỉ chạy kiểm tra, không triển khai. Server đọc cấu hình từ Parameter Store (`/taskmanly/staging/*`, đường dẫn giữ tên cũ). Script triển khai nằm ở `deploy/prod/`.

`docker-compose.prod.yml` (Caddy, app, PostgreSQL 18, Redis, tools) dùng để chạy toàn bộ trên một máy; chỉ Caddy mở cổng ra ngoài.
