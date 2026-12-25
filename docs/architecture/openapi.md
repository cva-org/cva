# OpenAPI

Spec OpenAPI 3.1 được sinh từ controller và DTO bằng `@nestjs/swagger`. Ba web dùng spec này để sinh client.

```mermaid
flowchart LR
  Code["Controller và DTO"] -->|"pnpm openapi:generate"| Spec["Spec user, admin, staff"]
  Spec -->|"pnpm api:generate"| User["web-user"]
  Spec --> Admin["web-admin"]
  Spec --> Staff["web-staff"]
```

## Khai báo endpoint

| Decorator | Dùng để |
| --- | --- |
| `@ApiSurface('user' \| 'admin' \| 'staff', …)` | Chọn web được thấy endpoint. Bắt buộc trên mỗi controller, method có thể ghi đè |
| `@ApiTags(...)` | Nhóm endpoint. Client của web chia thư mục theo tag |
| `@Operation({...})` | `operationId`, mô tả, status, kiểu trả về và các mã lỗi riêng |
| `@Public()`, `@Authenticated()`, `@RequirePermission(...)` | Quyền gọi, đồng thời quyết định phần `security` trong spec |

Một endpoint có thể thuộc nhiều web. Ví dụ `/auth` và `/me` có trong cả ba spec, `/admin/showtimes` có trong spec của admin và staff. Thiếu `@ApiSurface` thì lệnh sinh spec báo lỗi.

`@ApiSurface` chỉ chia tài liệu. **Nó không phải là phân quyền.** API vẫn kiểm quyền trên từng endpoint.

## Sinh spec

- Chạy `pnpm openapi:generate` sau khi sửa endpoint hoặc DTO, rồi commit spec. Kết quả nằm trong `apps/api/openapi/`, gồm `openapi.json` đầy đủ và ba file `user.json`, `admin.json`, `staff.json`. Lệnh build app trước, không cần Postgres, Redis hay file `.env`.
- Không đọc biến môi trường hoặc mở kết nối ở cấp module, vì lệnh sinh spec cũng import code đó.
- Khi chạy local, Swagger UI ở `/docs`.

## So với hợp đồng gốc

[`openapi/baseline.json`](../../openapi/baseline.json) là spec của bản Express, đã bỏ phần đặt vé và thanh toán. `pnpm openapi:compare` so spec hiện tại với file này để phát hiện đường dẫn, `operationId` hoặc kiểu dữ liệu bị lệch. Các khác biệt đã chấp nhận, kèm lý do, nằm trong [compare-openapi.mjs](../../apps/api/scripts/compare-openapi.mjs). Khi cố ý đổi hợp đồng, ghi thêm lý do vào đó trong cùng PR.

## Web

Mỗi web đọc file spec của mình. Orval sinh hook TanStack Query và kiểu TypeScript vào `src/api/generated/` của từng web. Không sửa tay code trong thư mục này. Khi backend đổi spec, chạy `pnpm api:generate`.

`notification` có spec riêng và không sinh client cho web.
