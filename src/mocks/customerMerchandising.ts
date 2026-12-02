import type { DemoState } from './seed';

export const productConditions: Readonly<Record<string, string>> = {
  'bo-gia-lai': 'Bơ già chuẩn độ sáp, 2–3 ngày tới độ dẻo ngon nhất',
  'xoai-gia-lai': 'Chín bói tự nhiên, thơm đậm đà, da vàng ươm',
  'cam-gia-lai': 'Trái mọng nước, vỏ mỏng, chuyên pha chế nước ép',
  'ca-chua-gia-lai': 'Cà chua dày cơm, đỏ mọng, ngọt thanh tự nhiên',
  'xa-lach-gia-lai': 'Xà lách tươi giòn thu hoạch sáng sớm, giữ ẩm chuẩn lạnh',
  'chanh-day-gia-lai': 'Chanh dây vỏ căng tím đậm, ruột vàng thơm nồng',
  'sau-rieng-gia-lai': 'Sầu riêng già múi vàng cơm dày, béo ngậy',
  'thanh-long-gia-lai': 'Thanh long chín mọng ngọt thanh, tai xanh tươi',
};

export const featuredProductIds = [
  'bo-gia-lai',
  'xoai-gia-lai',
  'cam-gia-lai',
  'ca-chua-gia-lai',
  'xa-lach-gia-lai',
  'chanh-day-gia-lai',
];

export function addCustomerProducts(_state: DemoState): void {
  // Chỉ dùng danh mục sản phẩm chuẩn thực tế từ seed / Database
}
