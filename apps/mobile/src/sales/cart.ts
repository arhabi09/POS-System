import { incrementQuantity } from '@pos/business-logic';
import type { CartInput, Discount } from '@pos/business-logic';
import type { Offer } from '@pos/contracts';

export type CartLine = {
  id: string;
  incidental?: string;
  variant: string;
  unit: string;
  name: string;
  sku: string;
  unitCode: string;
  /** Satuan ini boleh dijual pecahan. */
  fractional?: boolean;
  factor: string;
  quantity: string;
  price: string;
  discount: Discount;
  override?: { approval: string };
};
export type Cart = { lines: CartLine[]; discount: Discount };
export type CartAction =
  | { type: 'incidental'; line: CartLine }
  | { type: 'add'; offer: Offer; id: string; quantity?: string; price?: string }
  | { type: 'quantity'; id: string; quantity: string; price: string }
  | { type: 'discount'; id: string; discount: Discount; max: string }
  | { type: 'orderDiscount'; discount: Discount; max: string }
  | { type: 'override'; id: string; price: string; approval: string }
  | { type: 'restore'; cart: Cart }
  | { type: 'remove'; id: string }
  | { type: 'clear' };

const none: Discount = { kind: 'amount', value: '0' };
export const emptyCart: Cart = { lines: [], discount: none };

const gross = (l: CartLine) => Number(l.price) * Number(l.quantity);
/** Persentase diskon terhadap dasar; nominal dikonversi agar dapat dibandingkan dengan batas outlet. */
export function discountPercent(d: Discount, base: number) {
  if (d.kind === 'percent') return Number(d.value);
  return base > 0 ? (Number(d.value) / base) * 100 : Number(d.value) > 0 ? 100 : 0;
}

export function cartReducer(state: Cart, action: CartAction): Cart {
  switch (action.type) {
    case 'incidental':
      return { ...state, lines: [...state.lines, action.line] };
    case 'add': {
      const o = action.offer;
      // Baris yang sudah ada bertambah satu unit. Perubahan jumlah memakai aksi quantity.
      const same = state.lines.find(
        (l) => !l.incidental && l.variant === o.variantId && l.unit === o.unitId,
      );
      if (same)
        return {
          ...state,
          lines: state.lines.map((l) =>
            l === same ? { ...l, quantity: incrementQuantity(l.quantity) } : l,
          ),
        };
      return {
        ...state,
        lines: [
          ...state.lines,
          {
            id: action.id,
            variant: o.variantId,
            unit: o.unitId,
            name: o.variant === 'Default' ? o.name : `${o.name} · ${o.variant}`,
            sku: o.sku,
            unitCode: o.unit,
            fractional: o.fractional,
            factor: o.baseQuantity,
            quantity: action.quantity ?? '1',
            price: action.price ?? o.price,
            discount: none,
          },
        ],
      };
    }
    case 'quantity':
      return {
        ...state,
        lines: state.lines.map((l) =>
          l.id === action.id ? { ...l, quantity: action.quantity, price: action.price } : l,
        ),
      };
    case 'discount': {
      const line = state.lines.find((l) => l.id === action.id);
      if (!line || discountPercent(action.discount, gross(line)) > Number(action.max)) return state;
      return {
        ...state,
        lines: state.lines.map((l) => (l === line ? { ...l, discount: action.discount } : l)),
      };
    }
    case 'orderDiscount': {
      const base = state.lines.reduce((n, l) => n + gross(l), 0);
      if (discountPercent(action.discount, base) > Number(action.max)) return state;
      return { ...state, discount: action.discount };
    }
    case 'override':
      return {
        ...state,
        lines: state.lines.map((l) =>
          l.id === action.id && !l.incidental
            ? { ...l, price: action.price, override: { approval: action.approval } }
            : l,
        ),
      };
    case 'restore':
      return action.cart;
    case 'remove':
      return { ...state, lines: state.lines.filter((l) => l.id !== action.id) };
    case 'clear':
      return emptyCart;
  }
}

export function toCartInput(
  cart: Cart,
  s: { serviceRate: string; taxRate: string; taxIncluded: boolean },
): CartInput {
  return {
    lines: cart.lines.map(({ id, price, quantity, discount }) => ({
      id,
      price,
      quantity,
      discount,
    })),
    discount: cart.discount,
    serviceRate: s.serviceRate,
    taxRate: s.taxRate,
    taxIncluded: s.taxIncluded,
  };
}
