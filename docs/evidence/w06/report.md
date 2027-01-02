# Báo cáo Nghiệm thu Tuần 6 (`HMS-W6-THU` — Refs #25, #1)

- **Người thực hiện:** Đỗ Thị Thanh Thư (`thanhthu-1666`)
- **Reviewer:** Mai Ngọc Linh (`maingoclinh1681`)
- **Nhánh làm việc:** `Thanh-Thư` (`51ed2a3e966bb0e00a563fd72ab99a3755d6e6d0`)

---

## 1. Trạng thái các hạng mục Tuần 6
| Hạng mục | Trạng thái | Ghi chú thực tế |
|---|---|---|
| Rà soát Backend (`origin/Minh-Nhật` `3bf1867`) & DB (`origin/trang/checkpoint_1` `14c4ecc`) | **DONE** | Đã rà soát đầy đủ router, 5 tài khoản demo, 28 bảng (`V001`+`V002`), seed & SQL R01–R06. |
| Chạy kiểm thử **T01–T08** trên môi trường local (`127.0.0.1:8000`) | **PASS (8/8)** | Đã chạy lại thực tế ngày `30/12/2026` sau khi cấu hình `AUTH_SECRET` và seed 5 tài khoản thật; 8/8 ca đạt và SQL đối chiếu 0 lỗi (`overlap_rooms=0`, `dup_service_folio_items=0`, `invoice_payment_mismatch=0`). Chi tiết tại [w06-t01-t08-results.md](../../testing/w06-t01-t08-results.md). |
| Kiểm tra routing/proxy/restart & phân quyền 3 vai trò trên Cloud **VM1** | **PENDING (cần chạy trên VM1)** | Chưa có SSH tới Cloud VM1 thật; cấu hình `infra/nginx/hms.conf` và script `infra/nginx/verify-vm1.sh` đã sẵn sàng (đã kiểm tra trước đó trên Docker VM1 ở Tuần 5). |
| Tập hợp hồ sơ 6 tuần & phát hành | **DONE** | Đã tổng hợp tại `docs/release/6-week-summary.md` và `docs/release/demo-rehearsal-checklist.md`. |

---

## 2. Minh chứng kèm theo
- Log chạy thực tế ngày 23/12/2026: [verification-log.txt](verification-log.txt)
- Kết quả chi tiết T01–T08 & SQL đối chiếu: [w06-t01-t08-results.md](../../testing/w06-t01-t08-results.md)
- Script kiểm tra VM1: [verify-vm1.sh](../../../infra/nginx/verify-vm1.sh)
- Báo cáo Tuần 5 (`HMS-W5-THU`, PR #21): [../w05/report.md](../w05/report.md)
