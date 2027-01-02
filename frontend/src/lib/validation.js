// Luật số điện thoại di động Việt Nam (Thông tư 22/2014 & QĐ 798/QĐ-BTTTT):
// - Đầu số quốc gia 0 hoặc +84
// - Đầu nhà mạng hợp lệ: 3, 5, 7, 8, 9 + đúng 8 chữ số tiếp theo (tổng 10 số nội địa)
// - Cho phép dấu phân tách nhóm quen thuộc (khoảng trắng, '.', '-', '(', ')'), độ dài 10-20 ký tự
export const VN_PHONE_REGEX = /^(?:0|\+84)[ .()-]*[35789](?:[ .()-]*[0-9]){8}$/;

export const VN_PHONE_ERROR_MESSAGE =
  'Số điện thoại không đúng chuẩn Việt Nam (10 chữ số đầu 03, 05, 07, 08, 09 hoặc +84...).';

export function isValidVietnamPhone(value) {
  const trimmed = String(value || '').trim();
  return trimmed.length >= 10 && trimmed.length <= 20 && VN_PHONE_REGEX.test(trimmed);
}
