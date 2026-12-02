const saleReferencePrices: Partial<Record<string, number>> = {
  'bo-gia-lai': 42000,
  'xoai-gia-lai': 45000,
  'dua-thom-gia-lai': 24000,
  'ca-chua-gia-lai': 32000,
};

export function saleReferencePrice(id: string): number {
  return saleReferencePrices[id] ?? 0;
}
