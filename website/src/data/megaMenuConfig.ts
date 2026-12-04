import type {MenuItem} from '~/data/menus';
import {docsMenu, resourcesMenu} from '~/data/menus';
import type {Product} from '~/data/products';
import {products} from '~/data/products';

export type MegaMenuType = 'products' | 'docs' | 'resources';

export interface MegaMenuConfig {
  items: MenuItem[] | Product[];
  columns: 2 | 3;
}

export const megaMenuConfigs: Record<MegaMenuType, MegaMenuConfig> = {
  products: {items: products, columns: 3},
  docs: {items: docsMenu, columns: 2},
  resources: {items: resourcesMenu, columns: 2},
};
