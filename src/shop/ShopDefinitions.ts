import { tomeItemId, VANGUARD_TOME_SKILLS } from '../items/ItemCatalog';
import type { NpcId } from '../npcs/NpcDefinition';

/**
 * NPC shops - data only. A shop belongs to one NPC (talking to it opens the shop) and sells its listed items at
 * fixed Gold prices; one that `buysItems` also takes the player's items at each item's sell price (the Sell tab).
 */
export type ShopId = 'vanguard_master';

export interface ShopListing {
  itemId: string;
  /** Gold for one (a whole number, at least 1). */
  price: number;
}

export interface ShopDefinition {
  id: ShopId;
  npcId: NpcId;
  /** What it sells, in the order the Buy tab lists it. */
  items: readonly ShopListing[];
  /** It buys the player's items (the Sell tab) at each item's own sell price (ItemDefinition.sellPrice, default 0). */
  buysItems: boolean;
}

export const SHOPS: Readonly<Record<ShopId, ShopDefinition>> = {
  // the Vanguard Master in Dawnkeep's plaza: the 8 Vanguard skill tomes, 1 Gold each (test price)
  vanguard_master: {
    id: 'vanguard_master',
    npcId: 'vanguard_master',
    items: VANGUARD_TOME_SKILLS.map((skill) => ({ itemId: tomeItemId(skill), price: 1 })),
    buysItems: true,
  },
};

/** The shop an NPC runs, or null. */
export function shopOfNpc(npcId: string): ShopDefinition | null {
  return Object.values(SHOPS).find((s) => s.npcId === npcId) ?? null;
}

/** A listing of a shop, or null when the shop does not sell that item. */
export function listingOf(shop: ShopDefinition, itemId: string): ShopListing | null {
  return shop.items.find((l) => l.itemId === itemId) ?? null;
}
