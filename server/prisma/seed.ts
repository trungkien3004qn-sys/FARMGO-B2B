import { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

async function main() {
  console.log('🌱 Bắt đầu thiết lập cơ sở dữ liệu thực tế cho FARMGO B2B Enterprise...');

  // 1. Xóa toàn bộ đơn hàng và giao dịch cũ theo yêu cầu: "Hủy tất cả order để test từ đầu"
  await prisma.bioFertilizerOrder.deleteMany();
  await prisma.bioFertilizerProduct.deleteMany();
  await prisma.walletTransaction.deleteMany();
  await prisma.wallet.deleteMany();
  await prisma.shipmentOrder.deleteMany();
  await prisma.shipment.deleteMany();
  await prisma.greenVoucher.deleteMany();
  await prisma.greenPickup.deleteMany();
  await prisma.withdrawal.deleteMany();
  await prisma.claim.deleteMany();
  await prisma.escrowAllocation.deleteMany();
  await prisma.ledgerEntry.deleteMany();
  await prisma.orderItem.deleteMany();
  await prisma.order.deleteMany();
  await prisma.product.deleteMany();
  await prisma.user.deleteMany();

  console.log('🧹 Đã xóa sạch toàn bộ đơn hàng và lịch sử cũ (Order count = 0).');

  const passwordHash = bcrypt.hashSync('123456', 10);

  // 2. Tạo các tài khoản người dùng: ADMIN, DRIVER, BUYERS, và các NHÀ VƯỜN thực tế gắn với nông sản
  const admin = await prisma.user.create({
    data: {
      id: 'usr-admin-01',
      email: 'admin@farmgo.vn',
      passwordHash,
      name: 'Ban Điều Hành Kho Hub Trung Tâm',
      role: 'ADMIN',
      companyName: 'FARMGO HQ Logistics & Điều Phối',
      phone: '0909000999',
      address: 'Kho Hub Trung Tâm, KCN Tân Bình, TP.HCM',
    },
  });

  const driver = await prisma.user.create({
    data: {
      id: 'usr-driver-01',
      email: 'driver@farmgo.vn',
      passwordHash,
      name: 'Tài xế Nguyễn Văn Minh (Đội xe 1)',
      role: 'DRIVER',
      companyName: 'Xe tải lạnh 49C-128.92',
      phone: '0908246888',
      address: 'Đội xe tải lạnh 1.5 tấn - Kho Hub Tân Bình',
    },
  });

  await prisma.user.createMany({
    data: [
      {
        id: 'carrier-1',
        email: 'ghn.carrier@farmgo.vn',
        passwordHash,
        name: 'GHN Nông Sản Express',
        role: 'CARRIER',
        companyName: 'Công ty Vận Tải Nông Sản GHN Express',
        phone: '1900636677',
        address: '212 Trần Thị Kỷ, Phường 10, Quận 10, TP.HCM',
      },
      {
        id: 'carrier-2',
        email: 'gialai.carrier@farmgo.vn',
        passwordHash,
        name: 'Đội Xe Lạnh Cao Nguyên Gia Lai',
        role: 'CARRIER',
        companyName: 'HTX Vận Tải Lạnh Cao Nguyên Gia Lai',
        phone: '02693888999',
        address: 'QL14, TP. Pleiku, Gia Lai',
      },
      {
        id: 'usr-driver-02',
        email: 'driver2@farmgo.vn',
        passwordHash,
        name: 'Tài xế Trần Quốc Bảo (Đội xe 2)',
        role: 'DRIVER',
        companyName: 'Xe tải lạnh 81C-204.55',
        phone: '0914556677',
        address: 'Tuyến Pleiku - TP.HCM',
      },
      {
        id: 'usr-driver-03',
        email: 'driver3@farmgo.vn',
        passwordHash,
        name: 'Tài xế Lê Hoàng Tuấn (Đội xe 3)',
        role: 'DRIVER',
        companyName: 'Xe tải 1.5T 51D-682.19',
        phone: '0938778899',
        address: 'Tuyến Nội thành TP.HCM',
      },
    ],
  });

  // Nhà vườn 1: Nhà Vườn Chú Sáu (Đak Đoa, Gia Lai)
  const supplier1 = await prisma.user.create({
    data: {
      id: 'supplier-1',
      email: 'nhavuonchusau@farmgo.vn',
      passwordHash,
      name: 'Nhà Vườn Chú Sáu',
      role: 'SUPPLIER',
      companyName: 'Nông Trại Bơ & Nông Sản Gia Lai - Chú Sáu',
      phone: '0918234567',
      address: 'Xã Ia Băng, Huyện Đak Đoa, Gia Lai',
    },
  });

  // Nhà vườn 2: HTX Trái Cây Cao Nguyên Chư Sê (Gia Lai)
  const supplier2 = await prisma.user.create({
    data: {
      id: 'supplier-2',
      email: 'htxchuse@farmgo.vn',
      passwordHash,
      name: 'HTX Trái Cây Cao Nguyên Chư Sê',
      role: 'SUPPLIER',
      companyName: 'Hợp Tác Xã Trái Cây Cao Nguyên Chư Sê',
      phone: '0903889922',
      address: 'Thị trấn Chư Sê, Huyện Chư Sê, Gia Lai',
    },
  });

  // Nhà vườn 3: HTX Rau Củ Sạch Pleiku (Gia Lai)
  const supplier3 = await prisma.user.create({
    data: {
      id: 'supplier-3',
      email: 'htxpleiku@farmgo.vn',
      passwordHash,
      name: 'HTX Rau Củ Sạch Pleiku',
      role: 'SUPPLIER',
      companyName: 'Hợp Tác Xã Rau Củ Sạch Pleiku',
      phone: '0937654321',
      address: 'Xã An Phú, TP. Pleiku, Gia Lai',
    },
  });

  // Nhà vườn 4: Vườn Chanh Dây Mang Yang (Gia Lai)
  await prisma.user.create({
    data: {
      id: 'supplier-pending-1',
      email: 'trangtraimangyang@farmgo.vn',
      passwordHash,
      name: 'Vườn Chanh Dây Mang Yang',
      role: 'SUPPLIER',
      companyName: 'Hộ kinh doanh Nguyễn Thanh Tùng',
      phone: '0945112233',
      address: 'Thôn 2, Xã Kon Thụp, Huyện Mang Yang, Gia Lai',
    },
  });

  // Khách hàng F&B
  const buyer1 = await prisma.user.create({
    data: {
      id: 'customer-1',
      email: 'buyer1@farmgo.vn',
      passwordHash,
      name: 'The Coffee House (Flagship Cao Thắng)',
      role: 'BUYER',
      companyName: 'Công ty CP Seedcom F&B (The Coffee House)',
      phone: '02871082828',
      address: '86-88 Cao Thắng, Phường 4, Quận 3, TP.HCM',
    },
  });

  const buyer2 = await prisma.user.create({
    data: {
      id: 'customer-2',
      email: 'buyer2@farmgo.vn',
      passwordHash,
      name: 'Chuỗi Lẩu Haidilao Hotpot',
      role: 'BUYER',
      companyName: 'Công ty TNHH Haidilao Việt Nam',
      phone: '02836228888',
      address: 'Tầng 3, Vincom Center, 72 Lê Thánh Tôn, Bến Nghé, Quận 1, TP.HCM',
    },
  });

  const buyer3 = await prisma.user.create({
    data: {
      id: 'customer-3',
      email: 'buyer3@farmgo.vn',
      passwordHash,
      name: 'Phúc Long Coffee & Tea',
      role: 'BUYER',
      companyName: 'Công ty CP Phúc Long Heritage',
      phone: '02838228333',
      address: '42 Ngô Đức Kế, Bến Nghé, Quận 1, TP.HCM',
    },
  });

  // Nhà Sản Xuất Phân Bón Vi Sinh & Thu Mua Bã Hữu Cơ (Đối tác hữu cơ)
  const fertilizerProducer = await prisma.user.create({
    data: {
      id: 'usr-fertilizer-01',
      email: 'phanbon@farmgo.vn',
      passwordHash,
      name: 'Nhà Máy Phân Bón Vi Sinh FARMGO Bio',
      role: 'FERTILIZER',
      companyName: 'HTX Chế Biến Bã Hữu Cơ & Phân Bón Sinh Học',
      phone: '0988776655',
      address: 'Khu Nông Nghiệp Công Nghệ Cao, Củ Chi, TP.HCM',
    },
  });

  console.log('✅ Đã tạo các tài khoản người dùng thực tế (Nhà vườn Chú Sáu, HTX Cái Bè, HTX Đà Lạt, F&B Buyers, Nhà SX Phân bón FARMGO Bio)');

  // 3. DANH MỤC NÔNG SẢN VÙNG TRỒNG TẠI GIA LAI (12 RAU, CỦ + 20 TRÁI CÂY = 32 SẢN PHẨM)
  const realProducts = [
    // === 1. Danh mục vùng trồng rau, củ tại Gia Lai (12 sản phẩm) ===
    {
      id: 'xa-lach-gia-lai',
      supplierId: supplier3.id,
      name: 'Xà lách',
      category: 'RAU_CU',
      unit: 'kg',
      priceVnd: 24000,
      stockKg: 350,
      origin: 'Phước Hiệp, Tuy Phước; khu vực Pleiku, Đak Đoa',
      storageTemp: '2-6°C',
      shelfLifeDays: 5,
      imageUrl: '/product-photos/lettuce.webp',
      isActive: true,
    },
    {
      id: 'rau-cai-cac-loai-gia-lai',
      supplierId: supplier3.id,
      name: 'Rau cải các loại',
      category: 'RAU_CU',
      unit: 'kg',
      priceVnd: 18000,
      stockKg: 500,
      origin: 'Pleiku, Đak Đoa, Chư Păh; Tuy Phước, Tây Sơn, Hoài Ân',
      storageTemp: '2-6°C',
      shelfLifeDays: 4,
      imageUrl: '/product-photos/bok-choy.webp',
      isActive: true,
    },
    {
      id: 'ca-chua-gia-lai',
      supplierId: supplier3.id,
      name: 'Cà chua',
      category: 'RAU_CU',
      unit: 'kg',
      priceVnd: 25000,
      stockKg: 450,
      origin: 'Đak Đoa, Chư Păh, Pleiku; Vĩnh Thạnh, Tây Sơn',
      storageTemp: '8-12°C',
      shelfLifeDays: 6,
      imageUrl: '/product-photos/tomato.webp',
      isActive: true,
    },
    {
      id: 'dua-leo-gia-lai',
      supplierId: supplier3.id,
      name: 'Dưa leo',
      category: 'RAU_CU',
      unit: 'kg',
      priceVnd: 19000,
      stockKg: 420,
      origin: 'Đak Đoa, Chư Păh, Chư Sê; Tuy Phước, Phù Cát',
      storageTemp: '8-12°C',
      shelfLifeDays: 6,
      imageUrl: '/product-photos/cucumber.webp',
      isActive: true,
    },
    {
      id: 'ot-gia-lai',
      supplierId: supplier1.id,
      name: 'Ớt',
      category: 'RAU_CU',
      unit: 'kg',
      priceVnd: 42000,
      stockKg: 200,
      origin: 'Chư Sê, Chư Prông, Đak Pơ; Phù Cát, Tây Sơn, Phù Mỹ',
      storageTemp: '8-12°C',
      shelfLifeDays: 10,
      imageUrl: '',
      isActive: true,
    },
    {
      id: 'hanh-toi-gia-lai',
      supplierId: supplier1.id,
      name: 'Hành, tỏi',
      category: 'RAU_CU',
      unit: 'kg',
      priceVnd: 38000,
      stockKg: 300,
      origin: 'An Nhơn, Phù Cát, Phù Mỹ; một số vùng sản xuất rau màu ở Tuy Phước',
      storageTemp: '18-25°C',
      shelfLifeDays: 30,
      imageUrl: '',
      isActive: true,
    },
    {
      id: 'khoai-lang-gia-lai',
      supplierId: supplier1.id,
      name: 'Khoai lang',
      category: 'RAU_CU',
      unit: 'kg',
      priceVnd: 16000,
      stockKg: 600,
      origin: 'Đak Pơ, Kbang, Chư Sê; Tây Sơn, Phù Mỹ',
      storageTemp: '13-16°C',
      shelfLifeDays: 21,
      imageUrl: '/product-photos/sweet-potato.webp',
      isActive: true,
    },
    {
      id: 'khoai-tay-gia-lai',
      supplierId: supplier3.id,
      name: 'Khoai tây',
      category: 'RAU_CU',
      unit: 'kg',
      priceVnd: 22000,
      stockKg: 550,
      origin: 'Đak Đoa, Mang Yang',
      storageTemp: '10-15°C',
      shelfLifeDays: 21,
      imageUrl: '/product-photos/potato.webp',
      isActive: true,
    },
    {
      id: 'bap-ngo-gia-lai',
      supplierId: supplier1.id,
      name: 'Bắp (ngô)',
      category: 'RAU_CU',
      unit: 'kg',
      priceVnd: 15000,
      stockKg: 700,
      origin: 'Chư Prông, Đức Cơ, Ia Grai, Kông Chro; Phù Cát, Tây Sơn',
      storageTemp: '4-8°C',
      shelfLifeDays: 7,
      imageUrl: '',
      isActive: true,
    },
    {
      id: 'dau-phung-lac-gia-lai',
      supplierId: supplier1.id,
      name: 'Đậu phụng (lạc)',
      category: 'RAU_CU',
      unit: 'kg',
      priceVnd: 48000,
      stockKg: 350,
      origin: 'Phù Cát, Tây Sơn, Phù Mỹ, Hoài Nhơn; Kông Chro, Ia Pa',
      storageTemp: '18-24°C',
      shelfLifeDays: 45,
      imageUrl: '',
      isActive: true,
    },
    {
      id: 'bi-do-bi-xanh-gia-lai',
      supplierId: supplier3.id,
      name: 'Bí đỏ, bí xanh',
      category: 'RAU_CU',
      unit: 'kg',
      priceVnd: 14000,
      stockKg: 650,
      origin: 'Đak Đoa, Chư Sê, Kông Chro; Phù Cát, Tây Sơn',
      storageTemp: '12-16°C',
      shelfLifeDays: 20,
      imageUrl: '/product-photos/pumpkin.webp',
      isActive: true,
    },
    {
      id: 'dau-co-ve-dau-do-gia-lai',
      supplierId: supplier3.id,
      name: 'Đậu cô ve, đậu đỗ',
      category: 'RAU_CU',
      unit: 'kg',
      priceVnd: 28000,
      stockKg: 320,
      origin: 'Pleiku, Đak Đoa, Mang Yang; Hoài Ân, An Lão, Vĩnh Thạnh',
      storageTemp: '5-8°C',
      shelfLifeDays: 6,
      imageUrl: '',
      isActive: true,
    },

    // === 2. Danh mục vùng trồng trái cây tại Gia Lai (20 sản phẩm) ===
    {
      id: 'chuoi-gia-lai',
      supplierId: supplier2.id,
      name: 'Chuối',
      category: 'TRAI_CAY',
      unit: 'kg',
      priceVnd: 16000,
      stockKg: 800,
      origin: 'Chư Sê, Chư Prông, Đak Đoa, Mang Yang, Ia Grai, Hoài Nhơn',
      storageTemp: '13-15°C',
      shelfLifeDays: 7,
      imageUrl: '/product-photos/banana-tieu.webp',
      isActive: true,
    },
    {
      id: 'chanh-day-gia-lai',
      supplierId: supplier1.id,
      name: 'Chanh dây',
      category: 'TRAI_CAY',
      unit: 'kg',
      priceVnd: 26000,
      stockKg: 550,
      origin: 'Mang Yang, Ia Grai, Chư Sê, Chư Păh, An Khê',
      storageTemp: '8-12°C',
      shelfLifeDays: 10,
      imageUrl: '/product-photos/passion-fruit.webp',
      isActive: true,
    },
    {
      id: 'sau-rieng-gia-lai',
      supplierId: supplier2.id,
      name: 'Sầu riêng',
      category: 'TRAI_CAY',
      unit: 'kg',
      priceVnd: 85000,
      stockKg: 300,
      origin: 'Chư Sê, Đak Đoa, Mang Yang, Chư Păh, Đức Cơ, Hoài Ân, Vân Canh',
      storageTemp: '15-18°C',
      shelfLifeDays: 5,
      imageUrl: '',
      isActive: true,
    },
    {
      id: 'bo-gia-lai',
      supplierId: supplier1.id,
      name: 'Bơ',
      category: 'TRAI_CAY',
      unit: 'kg',
      priceVnd: 32000,
      stockKg: 450,
      origin: 'Đak Đoa, Chư Sê, Mang Yang, Chư Păh, Hoài Ân, Vân Canh',
      storageTemp: '10-15°C',
      shelfLifeDays: 5,
      imageUrl: '/product-photos/avocado-034.webp',
      isActive: true,
    },
    {
      id: 'xoai-gia-lai',
      supplierId: supplier2.id,
      name: 'Xoài',
      category: 'TRAI_CAY',
      unit: 'kg',
      priceVnd: 36000,
      stockKg: 400,
      origin: 'Mang Yang, Chư Prông, Ia Pa, Kbang, Phù Cát, Tây Sơn, Phù Mỹ',
      storageTemp: '12-15°C',
      shelfLifeDays: 6,
      imageUrl: '/product-photos/mango-cat-hoa-loc.webp',
      isActive: true,
    },
    {
      id: 'mit-gia-lai',
      supplierId: supplier2.id,
      name: 'Mít',
      category: 'TRAI_CAY',
      unit: 'kg',
      priceVnd: 28000,
      stockKg: 500,
      origin: 'Chư Sê, Đak Đoa, Mang Yang, Kông Chro, Hoài Ân, Tây Sơn',
      storageTemp: '12-16°C',
      shelfLifeDays: 6,
      imageUrl: '',
      isActive: true,
    },
    {
      id: 'thanh-long-gia-lai',
      supplierId: supplier2.id,
      name: 'Thanh long',
      category: 'TRAI_CAY',
      unit: 'kg',
      priceVnd: 24000,
      stockKg: 480,
      origin: 'Mang Yang, Chư Prông, Ia Pa, Hoài Ân, Phù Mỹ',
      storageTemp: '8-12°C',
      shelfLifeDays: 10,
      imageUrl: '/product-photos/dragon-fruit.webp',
      isActive: true,
    },
    {
      id: 'cam-gia-lai',
      supplierId: supplier2.id,
      name: 'Cam',
      category: 'TRAI_CAY',
      unit: 'kg',
      priceVnd: 25000,
      stockKg: 450,
      origin: 'Sơn Lang (Kbang), Đak Đoa, Ia Le (Chư Pưh), Tây Sơn',
      storageTemp: '8-12°C',
      shelfLifeDays: 12,
      imageUrl: '/product-photos/orange.webp',
      isActive: true,
    },
    {
      id: 'buoi-gia-lai',
      supplierId: supplier2.id,
      name: 'Bưởi',
      category: 'TRAI_CAY',
      unit: 'kg',
      priceVnd: 34000,
      stockKg: 380,
      origin: 'Kbang, Đak Đoa, Chư Sê, Hoài Ân, An Lão, Hoài Nhơn',
      storageTemp: '10-15°C',
      shelfLifeDays: 14,
      imageUrl: '/product-photos/pomelo.webp',
      isActive: true,
    },
    {
      id: 'dua-xiem-gia-lai',
      supplierId: supplier2.id,
      name: 'Dừa xiêm, dừa lấy nước',
      category: 'TRAI_CAY',
      unit: 'kg',
      priceVnd: 18000,
      stockKg: 700,
      origin: 'Hoài Nhơn, Phù Mỹ, Hoài Ân, Phù Cát',
      storageTemp: '8-12°C',
      shelfLifeDays: 14,
      imageUrl: '',
      isActive: true,
    },
    {
      id: 'chom-chom-gia-lai',
      supplierId: supplier2.id,
      name: 'Chôm chôm',
      category: 'TRAI_CAY',
      unit: 'kg',
      priceVnd: 35000,
      stockKg: 260,
      origin: 'Ia Grai, Kbang và một số vùng vườn cây ăn quả',
      storageTemp: '10-12°C',
      shelfLifeDays: 4,
      imageUrl: '',
      isActive: true,
    },
    {
      id: 'nhan-gia-lai',
      supplierId: supplier2.id,
      name: 'Nhãn',
      category: 'TRAI_CAY',
      unit: 'kg',
      priceVnd: 38000,
      stockKg: 280,
      origin: 'Kông Chro, Kbang, Ia Grai',
      storageTemp: '8-12°C',
      shelfLifeDays: 5,
      imageUrl: '',
      isActive: true,
    },
    {
      id: 'dua-thom-gia-lai',
      supplierId: supplier2.id,
      name: 'Dứa (thơm)',
      category: 'TRAI_CAY',
      unit: 'kg',
      priceVnd: 19000,
      stockKg: 520,
      origin: 'Chư Prông, Đức Cơ, Ia Pa, Vân Canh',
      storageTemp: '10-14°C',
      shelfLifeDays: 8,
      imageUrl: '/product-photos/pineapple.webp',
      isActive: true,
    },
    {
      id: 'na-mang-cau-gia-lai',
      supplierId: supplier1.id,
      name: 'Na (mãng cầu)',
      category: 'TRAI_CAY',
      unit: 'kg',
      priceVnd: 45000,
      stockKg: 240,
      origin: 'Kông Chro, Kbang, Chư Sê, Phù Mỹ',
      storageTemp: '10-14°C',
      shelfLifeDays: 4,
      imageUrl: '',
      isActive: true,
    },
    {
      id: 'quyt-gia-lai',
      supplierId: supplier2.id,
      name: 'Quýt',
      category: 'TRAI_CAY',
      unit: 'kg',
      priceVnd: 32000,
      stockKg: 320,
      origin: 'Kbang, Sơn Lang',
      storageTemp: '8-12°C',
      shelfLifeDays: 10,
      imageUrl: '/product-photos/mandarin.webp',
      isActive: true,
    },
    {
      id: 'oi-gia-lai',
      supplierId: supplier1.id,
      name: 'Ổi',
      category: 'TRAI_CAY',
      unit: 'kg',
      priceVnd: 22000,
      stockKg: 400,
      origin: 'Kông Chro, Đak Đoa, Chư Sê, Hoài Ân',
      storageTemp: '8-12°C',
      shelfLifeDays: 7,
      imageUrl: '/product-photos/guava.webp',
      isActive: true,
    },
    {
      id: 'du-du-gia-lai',
      supplierId: supplier1.id,
      name: 'Đu đủ',
      category: 'TRAI_CAY',
      unit: 'kg',
      priceVnd: 20000,
      stockKg: 420,
      origin: 'Chư Sê, Đak Đoa, Chư Prông',
      storageTemp: '10-14°C',
      shelfLifeDays: 6,
      imageUrl: '/product-photos/papaya.webp',
      isActive: true,
    },
    {
      id: 'chanh-gia-lai',
      supplierId: supplier1.id,
      name: 'Chanh',
      category: 'TRAI_CAY',
      unit: 'kg',
      priceVnd: 26000,
      stockKg: 350,
      origin: 'Kbang, Đak Đoa, Chư Sê',
      storageTemp: '8-12°C',
      shelfLifeDays: 14,
      imageUrl: '/product-photos/lime.webp',
      isActive: true,
    },
    {
      id: 'dau-tam-gia-lai',
      supplierId: supplier1.id,
      name: 'Dâu tằm',
      category: 'TRAI_CAY',
      unit: 'kg',
      priceVnd: 55000,
      stockKg: 150,
      origin: 'Hoài Ân, An Lão, Chư Pưh',
      storageTemp: '2-5°C',
      shelfLifeDays: 3,
      imageUrl: '',
      isActive: true,
    },
    {
      id: 'vai-gia-lai',
      supplierId: supplier2.id,
      name: 'Vải',
      category: 'TRAI_CAY',
      unit: 'kg',
      priceVnd: 48000,
      stockKg: 220,
      origin: 'Kông Chro',
      storageTemp: '4-8°C',
      shelfLifeDays: 5,
      imageUrl: '',
      isActive: true,
    },
  ];

  for (const p of realProducts) {
    await prisma.product.create({ data: p });
  }

  console.log(`✅ Đã nạp chính xác ${realProducts.length} nông sản chuẩn vào Database.`);

  // 4. Khởi tạo số dư ví ban đầu cho các bên
  await prisma.wallet.create({
    data: {
      userId: buyer1.id,
      availableBalanceVnd: 25000000,
      pendingEscrowVnd: 0,
      transactions: {
        create: [
          {
            type: 'TOPUP',
            amountVnd: 25000000,
            description: 'Nạp quỹ thanh toán B2B vào tài khoản Escrow (The Coffee House)',
            status: 'SUCCESS',
          },
        ],
      },
    },
  });

  await prisma.wallet.create({
    data: {
      userId: buyer2.id,
      availableBalanceVnd: 50000000,
      pendingEscrowVnd: 0,
    },
  });

  await prisma.wallet.create({
    data: {
      userId: supplier1.id,
      availableBalanceVnd: 0,
      pendingEscrowVnd: 0,
    },
  });

  await prisma.wallet.create({
    data: {
      userId: supplier2.id,
      availableBalanceVnd: 0,
      pendingEscrowVnd: 0,
    },
  });

  await prisma.wallet.create({
    data: {
      userId: supplier3.id,
      availableBalanceVnd: 0,
      pendingEscrowVnd: 0,
    },
  });

  console.log('✅ Đã nạp ví FarmGoPay / Ký Quỹ Escrow sẵn sàng.');
  console.log('🎉 Database hoàn toàn trống đơn hàng. Sẵn sàng cho người dùng test đặt đơn mới!');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
