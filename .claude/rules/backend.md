---
paths:
  - "apps/{api,payment,notification,ai}/**"
  - "packages/{backend,contracts}/**"
---

# Backend

## Chia trách nhiệm

- Controller nhận request đã kiểm tra, gọi service, trả DTO. Không chứa nghiệp vụ.
- Service giữ use case, mở transaction và quyết định thứ tự khóa. Repository chỉ đọc và ghi bảng của module mình.
- Luật nghiệp vụ tính toán được thì viết thành hàm thuần trong `*.policy.ts`, có unit test cho mốc biên.
- Module không import service hay repository của module khác. Cần dữ liệu thì khai báo port trong `ports/`, module sở hữu dữ liệu thực thi. Không dùng `forwardRef`.

## Quyền và lỗi

- Mọi endpoint khai báo quyền rõ ràng, kể cả endpoint công khai.
- Dữ liệu thuộc rạp phải lọc theo phạm vi rạp của người gọi. Ngoài phạm vi hoặc của người khác thì trả 404.
- Service ném exception của module, không tự trả HTTP status. Lỗi 500 không lộ chi tiết bên trong.
- Endpoint công khai có ghi dữ liệu hoặc gửi mail phải có rate limit.
- Không log mật khẩu, token, mã OTP, số tài khoản. Không trả hash hay token trong response.

## Gọi ra ngoài

- Không gọi dịch vụ khác hoặc API bên ngoài khi đang giữ transaction.
- Lệnh có thể bị gửi lại phải idempotent.
- Kết quả nghiệp vụ không phụ thuộc vào việc job nền có chạy hay không.

Đổi endpoint hoặc DTO thì sinh lại OpenAPI và client trong cùng PR.
