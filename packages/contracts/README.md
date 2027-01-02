# `@repo/contracts`

Hằng, kiểu và hàm nhỏ dùng chung giữa backend và web. Package không phụ thuộc framework hay thư viện kiểm tra dữ liệu. Chỉ đưa vào đây những gì cả hai phía cùng cần.

Import từ gốc package. Package được build ra `dist/`, nên chạy `pnpm --filter @repo/contracts build` sau khi sửa, hoặc để `pnpm dev` tự build lại.

## Vai trò và quyền

| Export | Nội dung |
| --- | --- |
| `ROLES`, `Role` | Bốn vai trò: `customer`, `staff`, `manager`, `admin` |
| `CINEMA_ROLES`, `CinemaRole`, `isCinemaRole()` | Vai trò gắn với một rạp |
| `PERMISSIONS`, `Permission` | Danh sách quyền. Tính năng mới thêm quyền của mình vào đây |
| `ROLE_PERMISSIONS` | Quyền của từng vai trò |
| `can()` | Vai trò có quyền hay không |

```ts
import { can, isCinemaRole } from '@repo/contracts';

can('manager', 'cinemas:read'); // true
can('manager', 'cinemas:manage'); // false
isCinemaRole('staff'); // true, phải lọc dữ liệu theo rạp
```

`can()` chỉ trả lời về quyền. Phạm vi rạp phải kiểm tra riêng ở backend.

## Response

| Export | Nội dung |
| --- | --- |
| `SuccessResponse.of()` | `{ success: true, data, message, timestamp }` |
| `PaginatedResponse.of()`, `Page`, `PaginationMeta` | Như trên, `data` là danh sách và có thêm `meta` |
| `ErrorResponse`, `ErrorDetail` | `{ success: false, code, message, errors?, timestamp, requestId? }` |
| `isErrorResponse()` | Kiểm tra dữ liệu lạ có phải response lỗi không |
| `COMMON_ERROR_CODE`, `CommonErrorCode` | Mã lỗi chung. Module có mã riêng dạng `MODULE.REASON` |
| `REQUEST_ID_HEADER` | Tên header `x-request-id` |

```ts
import { COMMON_ERROR_CODE, isErrorResponse, PaginatedResponse } from '@repo/contracts';

PaginatedResponse.of({ items: movies, page: 1, limit: 20, total: 45 });

const body: unknown = await response.json();
if (isErrorResponse(body) && body.code === COMMON_ERROR_CODE.CONFLICT) {
  // ...
}
```
