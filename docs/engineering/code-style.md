# Quy ước viết code

Prettier lo format, oxlint bắt lỗi thường gặp. File này ghi những quy ước công cụ chưa kiểm tra hết.

Luật của oxlint nằm trong `.oxlintrc.json` ở gốc, dùng chung cho mọi app và package. Mỗi workspace có script `"lint": "oxlint"`, không tạo file cấu hình riêng.

Toàn bộ code, comment, log và thông báo dùng tiếng Anh. Tài liệu viết tiếng Việt.

## Tên file

- Tên file viết `kebab-case`: `page-loading.tsx`, `query-client.ts`.
- File backend theo vai trò của NestJS: `users.service.ts`, `admin-users.controller.ts`, `users.repository.ts`, `sign-in-methods.reader.ts`. Tên class khớp tên file.
- Port đặt trong `ports/`, mỗi file một abstract class, tên file là tên port: `ports/sign-in-methods.ts`.
- Trong file có class, đặt import, kiểu và hằng trước class, helper nội bộ sau class.

Trách nhiệm của từng loại file sẽ ghi trong tài liệu kiến trúc backend.

## Giá trị cố định

Giá trị mang nghĩa (vai trò, trạng thái, phạm vi, lý do thu hồi…) khai báo một lần bằng hằng `as const` kèm kiểu có tên, rồi dùng kiểu đó ở mọi nơi. Không viết union tay (`'active' | 'banned'`) hay chuỗi rời không có kiểu:

```ts
export const USER_STATUSES = ['active', 'banned'] as const;
export type UserStatus = (typeof USER_STATUSES)[number];
```

Vị trí đặt hằng trong module theo tài liệu kiến trúc backend. Chỉ đưa vào `@repo/contracts` khi web cũng phải chạy logic với nó (như `ROLES`, `PERMISSIONS`, `can()`).

## Đặt tên kiểu

| Hậu tố | Dùng cho | Ví dụ |
| --- | --- | --- |
| *(không hậu tố)* | Entity | `User`, `AuthSession` |
| `…Input` | Đầu vào của use case | `LoginInput` |
| `New…`, `…Params` | Tham số của repository | `NewSession`, `ListUsersParams` |
| `…Result` | Kết quả của use case khi không phải entity | `SignInResult` |
| `Create…Dto`, `Update…Dto`, `…BodyDto`, `…QueryDto` | DTO request | `CreateUserDto`, `ListUsersQueryDto` |
| `…Dto` | DTO response | `UserAdminDto` |
| `…Exception` | Lỗi nghiệp vụ | `UserNotFoundException` |

Tên hiện trong spec OpenAPI phải giữ như hợp đồng gốc, vì web dùng tên này.

## Kiểu dữ liệu

- Không dùng `any`. Dữ liệu chưa rõ kiểu dùng `unknown` rồi kiểm tra.
- Không ép kiểu để qua lỗi biên dịch khi có thể sửa kiểu gốc.
- Service trả entity hoặc kết quả riêng, không trả DTO. Controller đổi sang DTO.

## Validation

- Backend dùng class-validator trong DTO, không dùng Zod.
- Form trên web dùng Zod với react-hook-form. Luật mật khẩu dùng chung nằm ở `@repo/web-core/password-schema`.
- Giới hạn dùng ở cả hai phía, như độ dài hoặc kích thước lưới, khai báo trong `@repo/contracts`.

## Import

- Backend và package chạy ESM. Mọi import tương đối phải kết thúc bằng `.js`, kể cả khi file nguồn là `.ts`: `./users.model.js`. Thiếu đuôi thì vẫn biên dịch được nhưng app không khởi động.
- Trong app backend, alias `#/` trỏ tới `src/`. Trong cùng module dùng đường dẫn tương đối, sang module khác dùng `#/modules/users/...`.
- Import thẳng file port và file module. Không tạo `index.ts` cho module nghiệp vụ, vì dễ sinh vòng import.
- Chỉ dùng `import type` cho kiểu. Class được inject qua constructor phải import thường, nếu không NestJS không tìm được provider.
- Code dùng chung giữa các app import từ package `@repo/...`.
- File `index.ts` của package chỉ chứa `export … from`.

## Không có tác dụng phụ khi import

Không đọc biến môi trường, mở kết nối hoặc chạy job ở cấp file. Việc đó nằm trong provider hoặc hook vòng đời của NestJS, để test và lệnh sinh OpenAPI import được code mà không cần hạ tầng.

## Comment

Viết ít và súc tích, bằng tiếng Anh. Ưu tiên 1 dòng, tối đa 2 dòng, kể cả JSDoc và comment trong file cấu hình.

- Chỉ giải thích điều khó thấy từ code, chẳng hạn thứ tự khóa hay một ràng buộc bảo mật. Code đã rõ thì không comment.
- Không lặp lại tên hàm, kiểu dữ liệu hoặc nội dung đã có trong README.
- Cần giải thích dài hơn thì viết vào README hoặc `docs/`.
- Đổi code thì sửa hoặc xóa comment đi kèm.

## Biến môi trường

Mỗi app có `.env.example` gồm tên biến, giá trị mẫu cho local và chú thích ngắn. Thêm biến mới thì sửa file này cùng lúc. Web đọc cấu hình lúc chạy, không nhúng vào bản build.
