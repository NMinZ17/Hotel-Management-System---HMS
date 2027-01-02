import { roomApi } from './api';

// Backend giới hạn tối đa 200 phòng/lần (mặc định 100). Lặp offset cho tới khi hết
// để không bị cắt dữ liệu khi có nhiều phòng. Trả về { data } giống roomApi.getAll().
export async function fetchAllRooms(params = {}, pageSize = 200, maxPages = 50) {
  const all = [];
  for (let i = 0; i < maxPages; i += 1) {
    const res = await roomApi.getAll({ ...params, limit: pageSize, offset: i * pageSize });
    const batch = Array.isArray(res.data) ? res.data : [];
    all.push(...batch);
    if (batch.length < pageSize) break;
  }
  return { data: all };
}