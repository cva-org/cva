# Deploy

Backend chạy trên Render bằng image từ GHCR. Ba web chạy trên Vercel. Database dùng Supabase, Redis dùng Upstash. Production dùng đúng image đã chạy trên staging.

> Các dịch vụ cloud của repo này chưa được dựng. Khi thiếu secret, workflow Staging bỏ qua bước deploy tương ứng và ghi cảnh báo. Làm theo [Setup cloud](../infra/cloud.md) trước lần deploy đầu tiên.

```mermaid
flowchart LR
  s(["Merge vào develop"]) --> b["Build image<br/>sha-*"] --> m["Migrate"] --> r["Render"] --> w["Vercel<br/>Preview"]
  p(["Release trên main"]) --> v["Gắn tag vX.Y.Z"] --> a["Duyệt"] --> pm["Migrate"] --> pr["Render"] --> pw["Vercel<br/>Production"]
```

## Nền tảng

| Lớp | Dịch vụ | Ghi chú |
| --- | --- | --- |
| Backend | Render Web Service | `cinema-nest-<app>-staging` và `cinema-nest-<app>`. Tắt Auto-Deploy |
| Web | Vercel | Mỗi web một project, Root Directory là `apps/<web>` |
| Database | Supabase Postgres | Mỗi môi trường một project, kết nối qua Session pooler |
| Redis | Upstash | Mỗi môi trường một database |
| Image | GHCR | `ghcr.io/<owner>/<repo>/<app>`, gồm `api`, `notification` và `migrate` |
| Email | Resend qua SMTP | Local dùng Mailpit |

## Staging

Workflow [staging.yml](../../.github/workflows/staging.yml) chạy khi push vào `develop`, hoặc chạy tay để deploy lại tất cả.

1. **Chọn app** so với lần Staging thành công gần nhất.
2. **Build** image, chỉ đẩy tag `sha-<7>`.
3. **Migrate** bằng image `migrate` với user `migration`. Đây là nơi duy nhất chạy migration, dịch vụ không tự migrate khi khởi động.
4. **Deploy backend** lên Render và chờ báo `live`. Thành công thì mới gắn tag `staging` cho image.
5. **Deploy web** lên Vercel, mỗi web một job.

Migration chạy trước khi bản mới lên, nên trong thời gian ngắn bản cũ vẫn chạy trên cấu trúc mới. Vì vậy migration phải tương thích ngược: thêm trước, bỏ ở lần release sau.

## Release

Chạy [release.yml](../../.github/workflows/release.yml) trên `main` và chọn `patch`, `minor` hoặc `major`. Workflow kiểm tra code trên `main` giống bản đang chạy ở staging, gắn tag `vX.Y.Z` cho image đang có tag `staging` rồi tạo GitHub Release. Bước này không build lại và không deploy.

Chạy Release ngay sau khi merge `develop` vào `main`. Nếu `develop` đã có thay đổi mới thì workflow dừng.

## Production

Chạy [production.yml](../../.github/workflows/production.yml) trên `main` và nhập version, ví dụ `v0.1.0`.

1. Kiểm tra version đã có GitHub Release.
2. Chờ người có quyền duyệt trong GitHub Environment `production`.
3. Migrate, rồi deploy `notification`, `api` và gắn tag `production` cho image.
4. Build ba web từ đúng tag và deploy lên Vercel.

**Rollback** bằng cách chạy Production với version cũ. Khi đó workflow không chạy migration và cũng không lùi migration, nên bản cũ phải chạy được trên cấu trúc hiện tại.

Hotfix cũng đi qua `develop`, xem [quy ước nhánh](../convention/branching.md#hotfix).

## Cấu hình

### GitHub Environment `staging` và `production`

| Key | Loại | Dùng cho |
| --- | --- | --- |
| `MIGRATION_DATABASE_URL` | Secret | Chạy migration bằng user `migration` |
| `RENDER_API_KEY` | Secret | Deploy lên Render |
| `VERCEL_TOKEN` | Secret | Đăng nhập Vercel CLI |
| `VERCEL_ORG_ID` | Variable | Team trên Vercel |
| `VERCEL_PROJECT_ID_USER`, `VERCEL_PROJECT_ID_ADMIN`, `VERCEL_PROJECT_ID_STAFF` | Variable | Project của từng web |
| `WEB_DOMAIN_USER`, `WEB_DOMAIN_ADMIN`, `WEB_DOMAIN_STAFF` | Variable | Chỉ staging, để gắn domain cho bản Preview |

### API trên Render

| Key | Giá trị |
| --- | --- |
| `DATABASE_URL` | URL Session pooler của user `api` |
| `REDIS_URL` | URL Upstash, dùng `rediss://` |
| `JWT_SECRET`, `AUTH_OTP_SECRET` | Riêng cho từng môi trường, ít nhất 32 ký tự |
| `SERVICE_PRIVATE_KEY` | Khóa riêng Ed25519, tạo bằng `pnpm keys:service` |
| `NOTIFICATION_URL` | Địa chỉ Notification, kết thúc bằng `/api/v1` |
| `CORS_ORIGINS` | Origin của **cả ba web**, cách nhau bằng dấu phẩy |
| `WEB_ORIGINS_USER`, `WEB_ORIGINS_ADMIN`, `WEB_ORIGINS_STAFF` | Origin của từng web. API dựa vào đây để chọn cookie refresh |
| `TRUST_PROXY` | `1` |
| `GOOGLE_CLIENT_ID`, `TMDB_ACCESS_TOKEN` | Tùy chọn. Thiếu thì chức năng tương ứng trả 503 |

### Notification trên Render

| Key | Giá trị |
| --- | --- |
| `DATABASE_URL` | URL Session pooler của user `notification` |
| `API_SERVICE_PUBLIC_KEY` | Khóa công khai cùng cặp với `SERVICE_PRIVATE_KEY` |
| `TRUST_PROXY` | `1` |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE` | `smtp.resend.com`, `465`, `true` |
| `SMTP_USER`, `SMTP_PASSWORD` | `resend` và API key của Resend |
| `MAIL_FROM` | Địa chỉ thuộc domain đã xác minh trên Resend |

### Web trên Vercel

| Key | Giá trị |
| --- | --- |
| `API_BASE_URL` | `https://api.<domain>/api/v1`, hoặc `api-staging` ở staging |
| `GOOGLE_CLIENT_ID` | Chỉ web khách, cùng giá trị với API |

Hai giá trị này được gửi xuống trình duyệt. Không đặt bí mật ở đây.

## Lưu ý

- Ba web và API phải dùng subdomain của cùng một domain, nếu không trình duyệt không gửi cookie refresh.
- Sau khi deploy, thử đăng nhập, refresh và đăng xuất trên cả ba web, và đăng nhập đồng thời ở hai web trong cùng trình duyệt.
- Đổi tên service trên Render thì workflow không tìm thấy service.
- Health Check Path trên Render là `/health`.
- Render Free ngủ sau 15 phút không có request, khi đó job nền cũng dừng.
