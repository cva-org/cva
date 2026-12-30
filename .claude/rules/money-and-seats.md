---
paths:
  - "apps/payment/**"
  - "apps/api/**/{orders,payments,refunds,tickets,pricing}/**"
---

# Tiền, ghế và vé

Sai ở đây là mất tiền hoặc bán trùng ghế. Đọc `docs/product` của phần liên quan trước. Thiếu luật hoặc con số thì dừng lại hỏi, không tự chọn.

- Một ghế của một suất chỉ thuộc một đơn, database phải tự chặn được.
- Số tiền do server tính. Không tin số tiền, giá hay trạng thái do web gửi lên hoặc nằm trên URL quay về.
- Webhook phải kiểm chữ ký trước khi ghi. Nhận trùng hoặc sai thứ tự chỉ có một hiệu ứng.
- Ghi nhận tiền và phát vé nằm trong cùng một transaction.
- Tiền vào mà không khớp đơn thì giữ lại để đối soát, không bỏ qua và không tự sửa.
- Hết hạn tính theo giờ của Postgres, không theo giờ của máy khách hay lúc job chạy.
- Phần đơn hàng không biết đang dùng cổng thanh toán nào.
- Máy local, test và staging luôn dùng cổng giả lập. Không gọi cổng thật để thử.
- Test bắt buộc: gửi trùng, đến muộn, đúng mốc hết hạn, hai request đồng thời.
