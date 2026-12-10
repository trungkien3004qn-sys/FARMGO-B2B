// Nguồn dữ liệu chuẩn duy nhất cho Tên & Địa chỉ của từng vai trò trong FARMGO B2B.
// Mọi fallback trên toàn bộ frontend phải dùng hằng số này để đảm bảo 1 người dùng = 1 tên + 1 địa chỉ duy nhất.

export const CANONICAL_ACCOUNTS = {
  BUYER: {
    id: 'customer-1',
    email: 'buyer1@farmgo.vn',
    name: 'Bốn Mùa – Four Seasons Quy Nhơn',
    phone: '0269 388 2828',
    taxCode: '5901286717',
    address: 'Đường Xuân Diệu, P. Lê Lợi, TP. Quy Nhơn, Gia Lai',
    deliveryZone: 'Quy Nhơn',
  },
  SUPPLIER: {
    id: 'supplier-1',
    email: 'nhavuonchusau@farmgo.vn',
    name: 'Nhà Vườn Chú Sáu',
    phone: '0978 224 668',
    taxCode: '5901189920',
    address: 'Thôn 2, Xã Ia Băng, Tỉnh Gia Lai',
    regionLabel: 'Thôn 2, Xã Ia Băng, Tỉnh Gia Lai',
  },
  CARRIER: {
    id: 'carrier-1',
    email: 'gialai.carrier@farmgo.vn',
    name: 'Đội Xe Lạnh Cao Nguyên Gia Lai',
    phone: '0269 377 9988',
    taxCode: '5901442211',
    address: '456 Phạm Văn Đồng, P. Thống Nhất, TP. Pleiku, Gia Lai',
  },
  DRIVER: {
    id: 'driver-1',
    email: 'driver@farmgo.vn',
    name: 'Tài xế Nguyễn Văn Minh',
    phone: '0914 812 892',
    vehiclePlate: 'Xe tải lạnh 81C-128.92',
    address: 'Bến xe Đức Long Gia Lai, 43 Lý Nam Đế, P. Trà Bá, TP. Pleiku, Gia Lai',
  },
  ADMIN: {
    id: 'admin-1',
    email: 'admin@farmgo.vn',
    name: 'Quản trị sàn',
  },
} as const;
