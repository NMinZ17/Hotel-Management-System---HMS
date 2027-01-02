const ROOM_IMAGES = [
  '/images/guong_don.jpg',
  '/images/giuong_don_rong.jpg',
  '/images/giuong_doi.jpg',];

export function roomImage(roomType) {
  const id = Number(roomType?.room_type_id) || 1;
  return ROOM_IMAGES[(id - 1) % ROOM_IMAGES.length];
}
const EXTRA_IMAGES = {
  1: ['/images/room/standard-2.jpg', '/images/room/standard-3.jpg', '/images/room/standard-4.jpg', '/images/room/standard-5.jpg'],
  2: ['/images/room/deluxe-2.jpg', '/images/room/deluxe-3.jpg', '/images/room/deluxe-4.jpg', '/images/room/deluxe-5.jpg'],
  3: ['/images/room/suite-1.jpg', '/images/room/suite-2.jpg', '/images/room/suite-3.jpg', '/images/room/suite-4.jpg'],
};

export function roomGallery(roomType) {
  return [roomImage(roomType), ...(EXTRA_IMAGES[roomType?.room_type_id] || [])];
}