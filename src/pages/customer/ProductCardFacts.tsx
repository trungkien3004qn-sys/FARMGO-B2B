import type { CustomerProduct } from '../../types';
import { productRatings } from '../../mocks/productRatings';
import { LucideIcon } from '../../components/shared/LucideIcon';

export function ProductCardFacts({ product }: { product: CustomerProduct }) {
  const rating = productRatings[product.id] ?? productRatings[product.commodityId];
  return <div className="market-card-facts">
    <div>{rating ? <><b><LucideIcon name="star" size={12} color="#f59e0b" fill="#f59e0b" /> {rating.score.toLocaleString('vi-VN')}</b>
      <span>{rating.count.toLocaleString('vi-VN')} đánh giá mẫu</span></> : <span>Chưa có đánh giá</span>}</div>
    <span>{product.originLabel || product.supplier.regionLabel || 'Chưa cập nhật khu vực'}</span>
  </div>;
}
