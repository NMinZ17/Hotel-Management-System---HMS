export const DEPOSIT_PERCENT = 30;
export const FREE_CANCEL_DAYS = 3;
export const BANK = { id: 'VietinBank', account: '105613152006', name: 'MAI NGOC LINH' };

export const depositOf = (total) => Math.round((Number(total) * DEPOSIT_PERCENT) / 100);

export function isLateCancel(checkIn) {
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' });
  return (Date.parse(checkIn) - Date.parse(today)) / 86400000 < FREE_CANCEL_DAYS;
}

export const qrUrl = (total, id) =>
  `https://img.vietqr.io/image/${BANK.id}-${BANK.account}-compact2.png?amount=${depositOf(total)}&addInfo=HMS${id}&accountName=${encodeURIComponent(BANK.name)}`;