const ROOM_IMAGES = [
  '/images/guong_don.jpg',
  '/images/giuong_don_rong.jpg',
  '/images/giuong_doi.jpg',];

export function roomImage(roomType) {
  const id = Number(roomType?.room_type_id) || 1;
  return ROOM_IMAGES[(id - 1) % ROOM_IMAGES.length];
}
const EXTRA_IMAGES = {
  1: ['/images/room/standard-1.jpg', '/images/room/standard-2.jpg'],
  2: ['/images/room/deluxe-1.jpg', '/images/room/deluxe-2.png'],
  3: ['/images/room/suite.jpg'],
};

export function roomGallery(roomType) {
  return [roomImage(roomType), ...(EXTRA_IMAGES[roomType?.room_type_id] || [])];
}