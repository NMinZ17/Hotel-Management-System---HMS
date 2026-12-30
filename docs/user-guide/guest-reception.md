# Hướng dẫn sử dụng Hệ thống Quản lý Khách sạn (HMS) — Dành cho Khách hàng & Lễ tân

Tài liệu hướng dẫn từng bước quy trình nghiệp vụ lưu trú trọn vòng đời trên giao diện Web HMS: **Tìm kiếm & Đặt phòng $\rightarrow$ Check-in $\rightarrow$ Sử dụng dịch vụ & Xem Folio $\rightarrow$ Xuất hóa đơn, Thanh toán & Check-out**.

---

## 1. Thông tin môi trường & Tài khoản thử nghiệm (Demo)

* **Địa chỉ triển khai (VM1):** `...` (Môi trường phát triển cục bộ: `http://localhost:5173`)
* **Tài liệu API Backend (Swagger):** `...`

> **Lưu ý bảo mật:** Tất cả tài khoản dưới đây là tài khoản thử nghiệm phục vụ kiểm thử và minh họa hệ thống, không chứa dữ liệu cá nhân thực tế.

| Vai trò | Tên đăng nhập / Email mẫu | Mật khẩu mẫu | Phạm vi thao tác |
| :--- | :--- | :--- | :--- |
| **Khách hàng A** | `khachhangtesta@gmail.com` | . | Tìm phòng, đặt phòng, hủy đơn, xem lịch sử & Folio cá nhân |
| **Khách hàng B** | `khachhangtestb@gmail.com` | . | Kiểm thử phân quyền chéo (chỉ xem được dữ liệu của Khách B) |
| **Lễ tân (Receptionist)** | `letan@test.com` | letan123 | Tra cứu đơn, Check-in, xuất hóa đơn, thu tiền, Check-out |

---

## 2. Hướng dẫn dành cho Khách hàng (Guest)

### Bước 1: Đăng nhập & Xem danh sách phòng
1. Truy cập trang chủ hệ thống và chọn **Đăng nhập** (hoặc **Đăng ký** nếu tạo tài khoản khách mới).
2. Tại thanh điều hướng trên cùng, chọn tab **Phòng** để xem toàn bộ danh sách phòng hiện có.
3. Sử dụng thanh công cụ phía trên để lọc phòng theo **Sức chứa**, **Loại phòng** (`Standard`, `Deluxe`, `Suite`) hoặc sắp xếp theo **Giá** (`Thấp → Cao` / `Cao → Thấp`). Bấm **Chi tiết phòng** trên từng thẻ để xem thông tin chi tiết.

### Bước 2: Tìm phòng trống & Đặt phòng (`/booking`)
1. Chuyển sang tab **Đặt phòng** trên thanh menu.
2. Nhập thông tin tìm kiếm:
   * **Ngày nhận phòng** và **Ngày trả phòng** (bắt buộc, ngày trả phòng phải sau ngày nhận phòng ít nhất 1 đêm).
   * **Số khách / phòng** và **Loại phòng** (tùy chọn).
3. Bấm **Tìm phòng trống**. Hệ thống hiển thị bảng các hạng phòng còn trống kèm số lượng phòng khả dụng và đơn giá/đêm.
4. Bấm **+ Thêm vào đơn đặt phòng** ở hạng phòng mong muốn (có thể thêm nhiều phòng trong cùng một đơn).
5. Tại khung **Đơn đặt phòng** phía dưới:
   * Điều chỉnh **Số người lớn** và **Số trẻ em** cho từng phòng (không vượt quá sức chứa tối đa của hạng phòng).
   * Nhập **Mã giảm giá**, **Mã khách đi cùng** hoặc **Ghi chú** (nếu có).
6. Bấm **Lưu & Xác nhận đặt phòng**. Phiếu xác nhận màu xanh hiển thị **Mã đơn đặt phòng (`reservation_id`)**, danh sách phòng được xếp và tổng tiền phòng (chưa gồm VAT).

### Bước 3: Quản lý Lịch sử đặt phòng & Hủy đơn (`/my-reservations`)
1. Chọn tab **Lịch sử đặt phòng** trên thanh điều hướng.
2. Bảng danh sách hiển thị các đơn đặt phòng của tài khoản đang đăng nhập kèm trạng thái:
   * **Đã xác nhận (`CONFIRMED`):** Có thể bấm **Xem chi tiết** hoặc bấm **Hủy đơn** nếu không còn nhu cầu lưu trú.
   * **Đang lưu trú (`CHECKED_IN`):** Sau khi lễ tân làm thủ tục nhận phòng, nút **Xem Folio** sẽ xuất hiện để chuyển nhanh sang bảng kê chi phí.
   * **Đã trả phòng (`CHECKED_OUT`) / Đã hủy (`CANCELLED`):** Lưu trữ lịch sử đối chiếu.

### Bước 4: Theo dõi Folio & Gọi dịch vụ khi đang lưu trú (`/my-folio`)
1. Khi đơn ở trạng thái **Đang lưu trú**, chọn tab **Folio của tôi** (hoặc bấm **Xem Folio** từ trang Lịch sử đặt phòng).
2. Hệ thống tự động tải thông tin lưu trú (`stay_id`) và bảng kê **Folio (`folio_id`)** của khách, bao gồm:
   * Chi tiết các khoản mục: **Tiền phòng**, **Dịch vụ**, **Giảm giá**, **Thuế VAT**.
   * Tổng hợp thanh toán: **Tạm tính**, **Thuế VAT**, **Tổng sau thuế**, **Đã thanh toán** và **Còn phải thu**.
3. Nếu phát sinh nhu cầu dịch vụ (đồ uống, giặt ủi, spa...), khách chọn dịch vụ, nhập số lượng và gửi yêu cầu; khoản phí dịch vụ sẽ được cộng trực tiếp vào Folio.

---

## 3. Hướng dẫn dành cho Lễ tân (Receptionist)

### Bước 1: Tra cứu hồ sơ khách (`/reception`)
1. Đăng nhập bằng tài khoản **Lễ tân** và mở màn hình quản lý **Lễ tân — Check-in / Thanh toán / Check-out**.
2. Tại khung **Tra cứu hồ sơ khách**, nhập **Mã đơn (`Reservation ID`)** hoặc **Mã lưu trú (`Stay ID`)** rồi bấm **Tải hồ sơ**.

### Bước 2: Làm thủ tục Nhận phòng (Check-in)
1. Với các đơn đang ở trạng thái `PENDING` hoặc `CONFIRMED`, kiểm tra thông tin phòng và ngày lưu trú.
2. Tại mục **1. Nhận phòng (Check-in)**, bấm **Xác nhận Check-in**.
3. Hệ thống kiểm tra điều kiện phòng sạch (`CLEAN`), tạo lượt lưu trú mới (**`Stay ID`**) và mở bảng kê chi phí (**`Folio ID`**).

### Bước 3: Xuất hóa đơn & Ghi nhận thanh toán
1. Tại mục **2. Bảng tính tiền Folio**, kiểm tra toàn bộ tiền phòng, dịch vụ phát sinh, thuế VAT và số tiền **Còn phải thu**.
2. Tại mục **3. Xuất hóa đơn & Ghi nhận thanh toán**, bấm **Xuất Hóa đơn từ Folio** để tạo mã hóa đơn (`Invoice ID`).
3. Nhập thông tin thu tiền:
   * **Số tiền thu (VNĐ)** (mặc định điền sẵn đúng số công nợ còn lại).
   * **Hình thức thanh toán:** `Tiền mặt (CASH)` hoặc `Chuyển khoản (TRANSFER)`.
   * **Mã giao dịch / ghi chú** (nếu chuyển khoản).
4. Bấm **Ghi nhận thanh toán**. Hệ thống cập nhật số tiền đã thanh toán và đưa số dư **Còn phải thu** về `0 VNĐ`.

### Bước 4: Làm thủ tục Trả phòng (Check-out)
1. Đảm bảo số dư **Còn phải thu** trên Folio đã bằng `0 VNĐ` (nếu còn công nợ, hệ thống sẽ hiển thị cảnh báo và chặn Check-out).
2. Tại mục **4. Trả phòng (Check-out)**, bấm **Xác nhận Check-out**.
3. Lượt lưu trú chuyển sang trạng thái `CHECKED_OUT` và trạng thái phòng tự động chuyển sang cần dọn (`DIRTY`) cho bộ phận buồng phòng.

---

## 4. Lưu ý kiểm tra phân quyền & Toàn vẹn dữ liệu
* Khách hàng chỉ có thể truy cập `reservation_id`, `stay_id` và `folio_id` thuộc quyền sở hữu của chính tài khoản đó; mọi yêu cầu truy cập chéo sang hồ sơ của khách khác đều bị từ chối (`403 Forbidden` / `404 Not Found`).
* Mọi con số tính toán trên màn hình **Folio** (tạm tính, giảm giá, thuế VAT, tổng sau thuế, còn phải thu) được đồng bộ trực tiếp từ API Backend/CSDL.