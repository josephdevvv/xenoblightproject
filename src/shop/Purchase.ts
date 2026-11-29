import { addItem, type InventoryState } from '../inventory/InventoryState';
import { itemDefinition } from '../items/ItemCatalog';
import type { ItemDefinition } from '../items/ItemDefinition';
import { listingOf, type ShopDefinition } from './ShopDefinitions';

/**
 * Buying from an NPC shop - pure rules, unit-tested. A purchase is checked whole before anything changes: the item
 * must be for sale, the Gold must cover the price and the bag must have room for the item. Then the Gold and the
 * bag change together (ShopService), or nothing changes.
 */
export type PurchaseError = 'notForSale' | 'invalidQuantity' | 'notEnoughGold' | 'bagFull';

export type PurchaseResult = { ok: true; cost: number; inventory: InventoryState } | { ok: false; error: PurchaseError };

export function checkPurchase(
  shop: ShopDefinition,
  itemId: string,
  quantity: number,
  gold: number,
  inventory: InventoryState,
  lookup: (id: string) => ItemDefinition | undefined = itemDefinition,
): PurchaseResult {
  const listing = listingOf(shop, itemId);
  if (!listing || !lookup(itemId)) return { ok: false, error: 'notForSale' };
  if (!Number.isInteger(quantity) || quantity < 1) return { ok: false, error: 'invalidQuantity' };
  const cost = listing.price * quantity;
  if (gold < cost) return { ok: false, error: 'notEnoughGold' };
  const added = addItem(inventory, itemId, quantity, lookup);
  if (!added.ok) return { ok: false, error: added.error === 'bagFull' ? 'bagFull' : 'notForSale' };
  return { ok: true, cost, inventory: added.state };
}
