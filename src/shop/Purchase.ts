import { addItem, takeFromSlot, type InventoryState } from '../inventory/InventoryState';
import { itemDefinition } from '../items/ItemCatalog';
import { sellPriceOf, type ItemDefinition } from '../items/ItemDefinition';
import { MAX_GOLD } from '../economy/GoldService';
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

/**
 * Selling to a shop - pure, unit-tested. The bag slot must still hold the item and at least `quantity` of it, the shop
 * must buy items and the item must have a price (an item without one - default 0 Gold - cannot be sold), and the Gold
 * must not pass its maximum. Then the items leave the bag and price x quantity Gold comes in, together (ShopService).
 */
export type SaleError = 'notBuying' | 'emptySlot' | 'wrongItem' | 'invalidQuantity' | 'notEnough' | 'noPrice' | 'goldFull';

export type SaleResult = { ok: true; gold: number; inventory: InventoryState } | { ok: false; error: SaleError };

export function checkSale(
  shop: ShopDefinition,
  bagIndex: number,
  itemId: string,
  quantity: number,
  gold: number,
  inventory: InventoryState,
  lookup: (id: string) => ItemDefinition | undefined = itemDefinition,
): SaleResult {
  if (!shop.buysItems) return { ok: false, error: 'notBuying' };
  const taken = takeFromSlot(inventory, bagIndex, itemId, quantity);
  if (!taken.ok) return { ok: false, error: taken.error };
  const price = sellPriceOf(lookup(itemId));
  if (price <= 0) return { ok: false, error: 'noPrice' };
  const total = price * quantity;
  if (gold + total > MAX_GOLD) return { ok: false, error: 'goldFull' };
  return { ok: true, gold: total, inventory: taken.state };
}

/** The amount to sell chosen in the shop: a whole number from 1 to what the slot holds (anything else is pulled in). */
export function clampSaleQuantity(quantity: number, stack: number): number {
  const most = Math.max(1, Math.floor(stack));
  if (Number.isNaN(quantity)) return 1;
  return Math.min(Math.max(1, Math.floor(quantity)), most);
}
