# Luồng bán hàng tại quầy

So sánh bản `1a7b28d` với bản tối ưu cục bộ ngày 16/12/2026. Phạm vi gồm mở bàn, lưu món, chuyển trạng thái bàn, thanh toán không in và khôi phục nháp. Không thay đổi giao diện thông báo, QR Order hay luồng in hóa đơn.

## Kết quả

| Phép đo                                                          |    Trước |      Sau |
| ---------------------------------------------------------------- | -------: | -------: |
| Câu SQL chuẩn bị khi lấy danh sách bàn, 12 bàn có khách          |      133 |       10 |
| Câu SQL chuẩn bị khi lấy danh sách đơn, 12 bàn có khách          |      133 |        9 |
| Lượt lấy toàn bộ danh sách bàn khi chốt giờ một bàn              |        1 |        0 |
| Câu SQL tra cứu lệnh thanh toán trong một lần thu tiền           |        4 |        2 |
| Lượt gọi API danh sách bàn khi tạo và thanh toán đơn mang về     |        1 |        0 |
| Lượt lấy chi tiết tính tiền trong cùng kịch bản                  |        2 |        1 |
| Từ bấm “Thanh toán không in” đến khi chuyển về đường dẫn khu vực | 120,1 ms | 121,4 ms |

Số câu SQL được đếm qua `DB.prepare` trong môi trường D1 cục bộ, riêng cho hai API danh sách. Mức giảm này không đại diện cho tốc độ toàn bộ ứng dụng hoặc chi phí D1. Trang khu vực đã dùng API tổng hợp từ trước. Khi chốt giờ, hệ thống vẫn tra cứu bàn của đơn và kiểm tra phiên bản.

Chrome chạy 7 lượt cho mỗi bản với khung nhìn 1440 × 900, 500 món mẫu, phiên mới và Service Worker tắt. Các API giả lập trong kịch bản tại quầy có độ trễ cố định 100 ms. Thời gian là trung vị, không bao gồm lúc nhân viên chọn phương thức trả tiền. Chênh lệch 1,3 ms không cho thấy tốc độ chuyển trang được cải thiện. Phép đo trình duyệt không bao gồm thời gian thực thi D1 từ xa.

## Kiểm tra lại

```sh
pnpm verify
node scripts/benchmark-pos-counter.mjs dist/client 7
CHECK_DRAFT=1 node scripts/benchmark-pos-counter.mjs dist/client 1
```

- Bộ kiểm thử kiểm tra phiên bản đơn, số tiền đã chốt, thanh toán lặp với cùng mã yêu cầu, 52 bàn và đồng bộ giữa hai kết nối POS.
- Máy chỉ áp dụng thay đổi từng bàn khi có đủ dữ liệu phù hợp. Lúc chuyển bàn, mất đồng bộ hoặc thiếu dữ liệu, máy tải lại từ máy chủ. Cửa hàng đã tắt rõ ràng `POS_REALTIME_DELTAS_V2` vẫn giữ lựa chọn này.
- Nháp đơn mới được lưu tối đa 12 giờ trong cùng tab, tách theo cửa hàng, nhân viên, thiết bị và bàn. Có thể khôi phục các món, ghi chú, số khách và danh sách khuyến mại đã chọn. Cần kiểm tra lại khách hàng. Việc lưu phụ thuộc vào bộ nhớ trình duyệt và không thay thế thao tác lưu lên máy chủ.
