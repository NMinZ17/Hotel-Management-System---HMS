"""Managed HMS policy and workflow knowledge base for grounded chatbot responses."""

from dataclasses import dataclass
import re
import unicodedata


def fold_vi(text: str) -> str:
    """Lowercase Vietnamese text and strip diacritics for reliable keyword matching."""
    if not text:
        return ""
    replaced = text.replace("đ", "d").replace("Đ", "D")
    decomposed = unicodedata.normalize("NFD", replaced)
    stripped = "".join(ch for ch in decomposed if unicodedata.category(ch) != "Mn")
    return re.sub(r"\s+", " ", stripped).strip().lower()


@dataclass(frozen=True)
class KnowledgeDoc:
    doc_id: str
    title: str
    section: str
    keywords: tuple[str, ...]
    content: str


KNOWLEDGE_DOCS: tuple[KnowledgeDoc, ...] = (
    KnowledgeDoc(
        doc_id="POL-CHECKIN",
        title="Chính sách nhận phòng & trả phòng HMS",
        section="Quy trình Check-in / Check-out (Mục 1)",
        keywords=(
            "nhan phong",
            "tra phong",
            "check in",
            "check-in",
            "checkin",
            "check out",
            "check-out",
            "checkout",
            "gio nhan",
            "gio tra",
            "gio check",
            "14:00",
            "12:00",
        ),
        content=(
            "• Giờ nhận phòng (check-in) tiêu chuẩn: 14:00; giờ trả phòng (check-out) tiêu chuẩn: 12:00 (giờ Việt Nam, Asia/Ho_Chi_Minh).\n"
            "• Điều kiện check-in trên hệ thống HMS: đơn đặt phòng phải ở trạng thái CONFIRMED, phòng vật lý phải sạch (CLEAN hoặc INSPECTED) và không đang bảo trì (maintenance_status = OK).\n"
            "• Khi check-in, hệ thống tự động tạo lượt lưu trú (stay), mở folio và ghi nhận chi phí tiền phòng theo giá đã chốt lúc đặt.\n"
            "• Trước khi check-out, mọi đơn dịch vụ đang xử lý phải được hoàn tất hoặc hủy; sau check-out phòng tự chuyển sang DIRTY và tạo nhiệm vụ dọn phòng."
        ),
    ),
    KnowledgeDoc(
        doc_id="POL-DEPOSIT",
        title="Chính sách đặt cọc & hủy phòng HMS",
        section="Quy định Tiền cọc 30% & Hoàn/Mất cọc (Mục 2)",
        keywords=(
            "dat coc",
            "tien coc",
            "nop coc",
            "huy phong",
            "huy don",
            "hoan coc",
            "hoan tien",
            "mat coc",
            "30%",
            "deposit",
            "chinh sach huy",
        ),
        content=(
            "• Mức đặt cọc yêu cầu: tối thiểu 30% tổng giá trị đơn đặt phòng sau giảm giá (DEPOSIT_RATE = 30%).\n"
            "• Khách đặt cọc trực tuyến có thể chọn Chuyển khoản (TRANSFER), Thẻ (CARD) hoặc Ví điện tử (EWALLET). Khoản cọc khách tự gửi sẽ ở trạng thái PENDING và cần Lễ tân hoặc Quản trị viên xác nhận sang PAID (khách không thể tự xác nhận hoặc chọn CASH trực tuyến).\n"
            "• Khi check-in, các khoản cọc đã PAID tự động chuyển sang APPLIED và được khấu trừ khi xuất hóa đơn.\n"
            "• Chính sách hủy đơn (chỉ hủy được khi đơn còn CONFIRMED, chưa check-in): nếu hủy trước ngày nhận phòng từ 3 ngày trở lên (check_in_date - hôm nay >= 3 ngày) tiền cọc PAID được chuyển sang hoàn cọc (REFUNDED); nếu hủy trong vòng dưới 3 ngày trước khi nhận phòng tiền cọc chuyển sang FORFEITED. Khoản cọc PENDING chưa xác nhận sẽ bị hủy bỏ."
        ),
    ),
    KnowledgeDoc(
        doc_id="POL-BILLING",
        title="Quy định Folio, Hóa đơn, Thuế VAT & Giảm giá HMS",
        section="Nghiệp vụ Tài chính & Thanh toán (Mục 3)",
        keywords=(
            "vat",
            "thue vat",
            "thue gtgt",
            "hoa don",
            "thanh toan",
            "phuong thuc",
            "ma giam gia",
            "khuyen mai",
            "discount",
            "folio",
            "8%",
            "chuyen khoan",
            "tien mat",
        ),
        content=(
            "• Tổng tiền ròng (net) = Tổng phí phòng và dịch vụ (CHARGE) - Giảm giá (DISCOUNT).\n"
            "• Thuế GTGT (VAT) mặc định là 8% tính trên tổng tiền ròng sau giảm giá (làm tròn chuẩn thương mại ROUND_HALF_UP).\n"
            "• Hệ thống hỗ trợ mã giảm giá theo phần trăm (PERCENT) hoặc số tiền cố định (FIXED) trong thời gian còn hiệu lực.\n"
            "• Các phương thức thanh toán hóa đơn tại quầy: Tiền mặt (CASH), Thẻ (CARD), Chuyển khoản (TRANSFER), Ví điện tử (EWALLET).\n"
            "• Sau khi folio đã đóng (CLOSED) hoặc hủy (VOID), hệ thống chặn tuyệt đối việc ghi thêm phí dịch vụ."
        ),
    ),
    KnowledgeDoc(
        doc_id="POL-BOOKING",
        title="Hướng dẫn quy trình đặt phòng trực tuyến HMS",
        section="Quy trình Đặt phòng (Mục 4)",
        keywords=(
            "cach dat phong",
            "huong dan dat",
            "quy trinh dat",
            "dat phong nhu the nao",
            "toi da bao nhieu dem",
            "30 dem",
            "dat nhieu phong",
            "khach di cung",
        ),
        content=(
            "• Bước 1: Chọn ngày nhận phòng, ngày trả phòng và số khách tại mục Đặt phòng để kiểm tra phòng trống theo thời gian thực.\n"
            "• Bước 2: Đăng nhập tài khoản khách (GUEST), chọn một hoặc nhiều loại phòng (tối đa 30 đêm/đơn, tổng số khách không vượt quá sức chứa loại phòng), có thể nhập mã giảm giá và chọn đặt cọc 30%.\n"
            "• Bước 3: Khi xác nhận, backend tự động khóa hàng nguyên tử trên PostgreSQL để gán phòng vật lý và chống đặt trùng lịch 100%, chốt giá theo thời điểm đặt.\n"
            "• Khách có thể xem lại đơn, nộp cọc bổ sung hoặc hủy đơn tại mục Lịch sử đặt phòng."
        ),
    ),
    KnowledgeDoc(
        doc_id="POL-AUTH-OTP",
        title="Quy định đăng ký tài khoản & xác minh Email OTP",
        section="Tài khoản & Xác thực (Mục 5)",
        keywords=(
            "dang ky",
            "tao tai khoan",
            "otp",
            "mat khau",
            "so dien thoai",
            "dang nhap",
            "xac minh email",
        ),
        content=(
            "• Đăng ký tài khoản khách yêu cầu: Họ và tên, Email chưa tồn tại, Số điện thoại Việt Nam hợp lệ (bắt đầu bằng 0 hoặc +84 theo sau 9 chữ số), và Mật khẩu tối thiểu 8 ký tự (gồm chữ và số, không dùng mật khẩu phổ biến).\n"
            "• Khi máy chủ bật chế độ xác minh Email OTP (có cấu hình SMTP), hệ thống gửi mã 6 chữ số có hiệu lực 5 phút, thời gian chờ gửi lại 60 giây và tối đa 5 lần nhập sai.\n"
            "• Phiên đăng nhập sử dụng JWT ký HS256 có hỗ trợ đăng xuất thu hồi token tức thì (/api/auth/logout)."
        ),
    ),
    KnowledgeDoc(
        doc_id="POL-REVIEWS",
        title="Quy định gửi & quản lý đánh giá khách hàng",
        section="Đánh giá sau lưu trú (Mục 6)",
        keywords=(
            "viet danh gia",
            "gui danh gia",
            "dieu kien danh gia",
            "sua danh gia",
            "xoa danh gia",
            "danh gia nhu the nao",
        ),
        content=(
            "• Chỉ tài khoản khách (GUEST) có lượt lưu trú đã hoàn tất trả phòng (CHECKED_OUT) mới có thể gửi đánh giá từ 1 đến 5 sao.\n"
            "• Mỗi lượt lưu trú chỉ được gửi tối đa 1 đánh giá (hệ thống tự động chọn lượt lưu trú đủ điều kiện gần nhất nếu khách không chọn thủ công).\n"
            "• Chủ đánh giá có quyền chỉnh sửa hoặc xóa đánh giá của mình; Quản trị viên (ADMIN) có quyền kiểm duyệt/xóa đánh giá."
        ),
    ),
    KnowledgeDoc(
        doc_id="POL-CONTACT",
        title="Thông tin liên hệ & địa chỉ HMS Demo Hotel",
        section="Thông tin Khách sạn (Mục 7)",
        keywords=(
            "dia chi",
            "khach san o dau",
            "o dau",
            "lien he",
            "hotline",
            "so dien thoai khach san",
            "email khach san",
            "ban do",
            "vi tri khach san",
        ),
        content=(
            "• Tên khách sạn: HMS Demo Hotel\n"
            "• Địa chỉ: 334 Nguyễn Trãi, Thanh Xuân, Hà Nội, Việt Nam\n"
            "• Hotline lễ tân: +84 24 0000 0000\n"
            "• Email đặt phòng & hỗ trợ: hmshotel.info@gmail.com\n"
            "• Giờ nhận / trả phòng: 14:00 / 12:00 (GMT+7)."
        ),
    ),
    KnowledgeDoc(
        doc_id="POL-RBAC",
        title="Chính sách phân quyền (RBAC) & an toàn dữ liệu HMS",
        section="Kiểm soát quyền truy cập (Mục 8)",
        keywords=(
            "phan quyen",
            "vai tro",
            "rbac",
            "quyen han",
            "admin lam gi",
            "le tan lam gi",
            "bao mat chatbot",
            "an toan du lieu",
        ),
        content=(
            "• Hệ thống áp dụng kiểm soát quyền tại tầng Backend API (RBAC): Khách vãng lai chỉ xem dữ liệu công khai (phòng, giá, dịch vụ, đánh giá, chính sách); Khách đăng nhập (GUEST) chỉ xem và thao tác đơn đặt phòng, cọc và folio của chính mình.\n"
            "• Nhân viên Buồng phòng / Kỹ thuật (HOUSEKEEPING / MAINTENANCE) chỉ thao tác tác vụ vận hành phòng, không truy cập dữ liệu tài chính hay đơn của khách.\n"
            "• Lễ tân (RECEPTION) xử lý check-in, check-out, xác nhận cọc, hóa đơn/thanh toán; Quản trị viên (ADMIN) có quyền quản trị danh mục CRUD và xem 6 báo cáo thống kê R01–R06.\n"
            "• Chatbot chỉ gọi các hàm đọc (read-only) trong danh sách cho phép của Backend, không thực thi SQL tùy ý và không tiết lộ dữ liệu vượt quyền."
        ),
    ),
)


def search_knowledge(question: str, limit: int = 2) -> list[KnowledgeDoc]:
    """Return top matching HMS policy/workflow documents based on folded keyword hits."""
    folded = fold_vi(question)
    if not folded:
        return []
    scored: list[tuple[int, KnowledgeDoc]] = []
    for doc in KNOWLEDGE_DOCS:
        score = 0
        for kw in doc.keywords:
            if kw in folded:
                score += 2 if " " in kw else 1
        if score > 0:
            scored.append((score, doc))
    scored.sort(key=lambda item: item[0], reverse=True)
    return [doc for _, doc in scored[:limit]]
