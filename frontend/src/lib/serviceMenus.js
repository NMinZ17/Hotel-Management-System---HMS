// Khóa phải trùng với nhãn loại trên thẻ: FOOD, BEVERAGE, LAUNDRY
export const SERVICE_MENUS = {
  FOOD: {
    note: 'Phục vụ 6:30 – 10:00 tại nhà hàng',
    groups: [
      { title: 'Món Việt', items: [['Phở bò'], ['Bánh mỳ'], ['Bún chả'], ['Xôi'], ['Bánh bao']] },
      { title: 'Món Âu', items: [['Trứng ốp la, thịt xông khói, xúc xích'], ['Bánh mì bơ mứt'], ['Spaghetti']] },
      { title: 'Món ăn Healthy', items: [ ['Salad rau củ'], ['Pasta'], ['Ngũ cốc'], ['Các loại hạt: Hạt điều, Hạt dẻ']] },
      { title: 'Đồ uống', items: [['Cà phê'], ['Trà xanh Thái Nguyên'], ['Trà sữa'], ['Nước ép hoa quả theo mùa']] },
    ],
  },
  BEVERAGE: {
    note: 'Đặt sẵn trong tủ lạnh tại phòng',
    groups: [
      { title: 'Đồ uống', items: [['Nước suối', '10.000'], ['Nước ngọt', '10.000 - 20.000'], ['Bia lon', '30.000']] },
      { title: 'Đồ uống pha', items: [['Cà phê', '10.000'], ['Trà', '10.000']] },
      { title: 'Ăn nhẹ', items: [['Snack', '10.000 - 15.000'], ['Mì ly', '25.000'], ['Kitkat', '20.000'], ['Pepero', '30.000']] },
    ],
  },
  LAUNDRY: {
    note: 'Thời gian lấy đồ theo yêu cầu. Tuy nhiên, nếu trong một khung giờ trả có nhiều đồ cần giặt nhân viên sẽ ưu tiên cho khách mang đồ xuống trước và trả chậm nhất 1 tiếng so với thời gian mong muốn của khách hàng. Quần áo khách có thể mang xuống cho nhân viên vào bất kỳ khung giờ nào trước 20:00 hoặc nhân viên sẽ lên lấy đồ vào 09:00 hàng ngày.',
    groups: [
      { title: 'Bảng giá', items: [['Áo sơ mi', '30.000'], ['Quần dài', '35.000'], ['Đầm / váy', '50.000']] },
    ],
  },
};