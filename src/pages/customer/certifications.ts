import type { CustomerProduct } from '../../types';

export type CertificationKey = 'vietgap' | 'globalgap' | 'ocop';

function normalizeCertToken(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

export function getProductCertifications(product: CustomerProduct): string[] {
  const raw = [
    ...(product.certifications ?? []),
    ...(product.supplier.certifications ?? []),
  ];
  const seen = new Set<string>();
  const unique: string[] = [];
  for (const item of raw) {
    const trimmed = item.trim();
    if (!trimmed) continue;
    const key = normalizeCertToken(trimmed);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    unique.push(trimmed);
  }
  return unique;
}

export function matchesCertificationFilter(
  product: CustomerProduct,
  certFilter: string
): boolean {
  const target = normalizeCertToken(certFilter);
  if (!target) return true;
  const certs = getProductCertifications(product).map(normalizeCertToken);
  if (target === 'vietgap') {
    return certs.some(token => token.includes('vietgap'));
  }
  if (target === 'globalgap') {
    return certs.some(token => token.includes('globalgap'));
  }
  if (target === 'ocop') {
    return certs.some(token => token.includes('ocop'));
  }
  return certs.some(token => token === target);
}
