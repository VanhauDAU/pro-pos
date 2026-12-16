# Hiệu suất POS và độ tin cậy của thông báo đẩy

Đo ngày 16/12/2026. Bản gốc là `db5a7f4`. Bản cập nhật giữ nguyên nhật ký thông báo hiện có của POS.

## Kết quả trên Chrome

| Chỉ số                                               |        Trước |          Sau |   Mức giảm |
| ---------------------------------------------------- | -----------: | -----------: | ---------: |
| Từ điều hướng đến khi có dòng món đầu tiên trong DOM |     480,4 ms |     427,2 ms |      11,1% |
| Giải mã xong ảnh đầu tiên                            |     563,1 ms |     484,1 ms |      14,0% |
| Sáu ảnh đầu có dữ liệu để hiển thị                   |     646,2 ms |     504,7 ms |      21,9% |
| Nhấn thêm món đến khi số lượng xuất hiện trong DOM   |      17,2 ms |      14,8 ms |      14,0% |
| LCP ghi nhận trước khi thêm món                      |       576 ms |       508 ms |      11,8% |
| Số dòng món được dựng ban đầu                        |          500 |           16 |      96,8% |
| Số yêu cầu ảnh trước khi cuộn                        |           10 |           10 |         0% |
| Độ dịch chuyển bố cục (CLS)                          |            0 |            0 | Giữ nguyên |
| JavaScript khởi động trang khu vực, gzip             | 423.651 byte | 407.153 byte |       3,9% |

Mỗi bản chạy 9 lượt độc lập. Bảng dùng trung vị theo từng chỉ số. Chrome 159.0.8154.59 chạy trên cùng máy, khung nhìn 390 × 844, mô phỏng CPU chậm 4 lần, giảm chuyển động và tắt Service Worker trong phép đo. Mỗi lượt dùng phiên trình duyệt mới. Máy chủ cục bộ trả 500 món mẫu thuộc 10 nhóm. Mỗi URL ảnh trả cùng tệp WebP 14.676 byte sau 80 ms. API, thiết bị và mạng thực tế sẽ cho kết quả khác.

Kịch bản mở đơn mang về ở chế độ chọn món, thêm món đầu, cuộn tới món cuối, tìm “499”, xóa từ khóa và kiểm tra số lượng đã chọn. Thời gian cập nhật số lượng chỉ đo một thao tác bằng JavaScript đến lúc DOM thay đổi. LCP có thể ghi nhận màn hình chờ. Số liệu JavaScript tính riêng theo đồ thị phụ thuộc trang khu vực trong manifest Vite. Bản mới đạt ngưỡng kiểm tra mặc định, còn vượt mục tiêu nghiêm ngặt 300 KiB JavaScript và 30 tệp (thực tế 47 tệp).

Để đo lại, chạy cùng tập lệnh trên hai thư mục chứa bản build đã lưu.

```sh
pnpm build
node scripts/benchmark-pos-picker.mjs dist/client 9
pnpm check:perf-budget
pnpm test:integration tests/integration/push-notifications.test.ts
```

## Thông báo đẩy

Với 100 đăng ký giả lập, dịch vụ đẩy trả lỗi 503 cho 20 đăng ký ở lần đầu và chấp nhận khi thử lại. Cả hai bản đều đạt 80/100 ở lần đầu. Bản cũ dừng ở đó. Bản mới đạt 100/100 sau khi cho 20 lượt lỗi đến hạn và chạy lại bộ gửi. 80 lượt thành công ban đầu chỉ gửi một lần. Phép thử chủ động đặt thời điểm thử lại, không đo độ trễ của cron.

Máy chủ ghi hàng đợi D1 theo từng đăng ký đủ điều kiện, rồi gửi nền. Cron mỗi phút xử lý các lượt đến hạn trong vòng một giờ. Khi gặp lỗi tạm thời, máy chủ tăng thời gian chờ và tôn trọng Retry-After. Mỗi lần gửi đều kiểm tra lại người dùng, thiết bị và cài đặt. Hệ thống bỏ qua yêu cầu đã xử lý khi thử lại, xóa đăng ký hết hiệu lực và xóa nội dung khỏi hàng đợi sau khi kết thúc. POS đối chiếu yêu cầu và thông báo nội bộ khi trở lại ứng dụng, khi có mạng và định kỳ.

[Chuẩn Web Push, mục 5](https://www.rfc-editor.org/rfc/rfc8030.html#section-5) phân biệt việc dịch vụ chấp nhận tin và việc thiết bị nhận tin. Không có xác nhận từ điện thoại thật trong phép đo. Những trường hợp còn rủi ro gồm thiếu quyền hoặc đăng ký hợp lệ, thiết bị ngoại tuyến quá hạn, lỗi xảy ra giữa lúc lưu nghiệp vụ và ghi hàng đợi, hoặc dịch vụ đã nhận nhưng máy chủ mất phản hồi và thử lại.

## Phát hành

Áp dụng migration `0093_push_deliveries.sql` trước khi triển khai Worker. Kiểm tra khóa VAPID, lịch chạy mỗi phút và cập nhật PWA. Nên thử trên thiết bị thật ở cả trạng thái mở POS, khóa màn hình và mất mạng rồi kết nối lại. Các thay đổi này mới được kiểm tra cục bộ.
