import type { CharacterData } from '../data/CharacterData';
import { GoldService } from '../economy/GoldService';
import { InventoryService } from '../inventory/InventoryService';
import { checkPurchase, checkSale, type PurchaseError, type SaleError } from './Purchase';
import { SHOPS, type ShopId } from './ShopDefinitions';

/**
 * Buys from an NPC shop: the rules (Purchase) decide first, then the Gold is paid and the item put in the bag in the
 * same step - never one without the other. Uses the game's own Gold and Inventory services, so the HUD, the
 * Inventory window and the save file see the change like any other.
 */
export const ShopService = {
  /** null = bought; otherwise why nothing changed. */
  buy(character: CharacterData, shopId: ShopId, itemId: string, quantity = 1): PurchaseError | null {
    const shop = SHOPS[shopId];
    const check = checkPurchase(shop, itemId, quantity, GoldService.get(character), InventoryService.state(character));
    if (!check.ok) return check.error;
    // both were checked just now: paying cannot fail, and the bag has room
    if (!GoldService.spend(character, check.cost)) return 'notEnoughGold';
    const added = InventoryService.add(character, itemId, quantity);
    if (added !== null) {
      GoldService.add(character, check.cost); // never reached (checked above) - but never keep Gold for nothing
      return 'bagFull';
    }
    return null;
  },

  /**
   * Sells `quantity` of the item in one bag slot: the rules (checkSale) decide first, then the items leave the bag and
   * the Gold comes in, in the same step. null = sold. Called once per confirmed sale: a second call for the same slot
   * finds it changed and is refused (no double sale).
   */
  sell(character: CharacterData, shopId: ShopId, bagIndex: number, itemId: string, quantity: number): SaleError | null {
    const check = checkSale(SHOPS[shopId], bagIndex, itemId, quantity, GoldService.get(character), InventoryService.state(character));
    if (!check.ok) return check.error;
    const taken = InventoryService.takeFromSlot(character, bagIndex, itemId, quantity);
    if (taken !== null) return taken;
    GoldService.add(character, check.gold);
    return null;
  },

  /** Why selling would fail now (null = it can be sold): the Sell button's state. */
  saleProblem(character: CharacterData, shopId: ShopId, bagIndex: number, itemId: string, quantity: number): SaleError | null {
    const check = checkSale(SHOPS[shopId], bagIndex, itemId, quantity, GoldService.get(character), InventoryService.state(character));
    return check.ok ? null : check.error;
  },

  /** Why buying one would fail now (null = it can be bought): the Buy button's state. */
  problem(character: CharacterData, shopId: ShopId, itemId: string): PurchaseError | null {
    const check = checkPurchase(SHOPS[shopId], itemId, 1, GoldService.get(character), InventoryService.state(character));
    return check.ok ? null : check.error;
  },
};
