# `@repo/web-core`

Phần logic dùng chung cho ba web: gọi API, phiên đăng nhập, điều hướng và cấu hình.

| Import | Nội dung |
| --- | --- |
| `@repo/web-core/api-client` | `apiFetch`, tự refresh khi gặp 401. Client sinh bằng orval dùng hàm này |
| `@repo/web-core/session`, `require-auth` | Phiên đăng nhập và chặn trang theo vai trò hoặc quyền |
| `@repo/web-core/navigation` | `Link`, `useNavigate`, `useSearchParams` và các hook điều hướng |
| `@repo/web-core/use-leave-guard` | Hỏi lại khi rời trang chưa lưu. Không chặn được nút Back của trình duyệt |
| `@repo/web-core/runtime-config` | `API_BASE_URL` và `GOOGLE_CLIENT_ID`, đọc lúc chạy nên một image dùng được cho mọi môi trường |
| `@repo/web-core/internal-auth/*` | Trang đăng nhập và quên mật khẩu của web admin và staff |
| `@repo/web-core/testing/*` | Đồ giả cho `next/navigation` khi viết test |

Access token chỉ nằm trong bộ nhớ. Mỗi web có cookie refresh riêng do API đặt theo `Origin`.
