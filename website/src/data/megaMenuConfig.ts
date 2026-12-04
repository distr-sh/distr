import type {MenuItem} from '~/data/menus';
import {docsMenu, pricingMenu, resourcesMenu} from '~/data/menus';
import type {Product} from '~/data/products';
import {products} from '~/data/products';

export type MegaMenuType = 'products' | 'docs' | 'pricing' | 'resources';

export interface MegaMenuConfig {
  items: MenuItem[] | Product[];
  columns: 1 | 2 | 3;
}

export const megaMenuConfigs: Record<MegaMenuType, MegaMenuConfig> = {
  products: {items: products, columns: 3},
  docs: {items: docsMenu, columns: 2},
  pricing: {items: pricingMenu, columns: 1},
  resources: {items: resourcesMenu, columns: 2},
};
