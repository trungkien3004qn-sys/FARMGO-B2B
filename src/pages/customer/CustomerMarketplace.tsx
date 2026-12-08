import { BuyerZaloPromo } from './BuyerZaloPromo';
import { BuyerSupplierStore } from './BuyerSupplierStore';
import { HarvestPreorders } from '../HarvestPreorders';
import { FinancePage } from '../FinancePage';
import { BusinessProfilePage } from '../BusinessProfilePage';
import { ClaimsPage } from '../ClaimsPage';
import { Routes, Route, Navigate } from 'react-router-dom';
import { CatalogPage } from './CatalogPage';
import { CheckoutPage } from './CheckoutPage';
import { OrdersPage } from './OrdersPage';
import { OrderDetailPage } from './OrderDetailPage';
import { BuyerHomePage } from './BuyerHomePage';
import { ProductDetailPage } from './ProductDetailPage';
import { FarmGoPayPage } from './FarmGoPayPage';
import { CustomerStoreLayout } from './CustomerStoreLayout';
import { RoleOrderHistoryPage } from '../RoleOrderHistoryPage';
export function CustomerMarketplace() {
  return <CustomerStoreLayout><Routes><Route path="wallet" element={<FarmGoPayPage />} /><Route path="finance" element={<FinancePage/>}/><Route path="claims" element={<ClaimsPage/>}/><Route path="profile" element={<><BusinessProfilePage /><BuyerZaloPromo /></>}/><Route index element={<BuyerHomePage />} /><Route path="stores/:supplierId" element={<BuyerSupplierStore />} /><Route path="catalog" element={<CatalogPage />} /><Route path="products/:id" element={<ProductDetailPage />} /><Route path="checkout" element={<CheckoutPage />} /><Route path="preorders" element={<HarvestPreorders />} /><Route path="orders" element={<OrdersPage />} /><Route path="history" element={<RoleOrderHistoryPage role="BUYER" />} /><Route path="orders/:id" element={<OrderDetailPage />} /><Route path="*" element={<Navigate to="/customer" replace />} /></Routes></CustomerStoreLayout>;
}
