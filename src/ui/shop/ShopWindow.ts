import Phaser from 'phaser';
import { PALETTE } from '../../config/palette';
import type { CharacterData } from '../../data/CharacterData';
import { GoldService } from '../../economy/GoldService';
import { t } from '../../i18n';
import { labels } from '../../i18n/labels';
import { localize } from '../../i18n/phaser';
import { INVENTORY_SLOT_COUNT } from '../../inventory/InventorySlots';
import { InventoryService } from '../../inventory/InventoryService';
import { itemCount } from '../../inventory/InventoryState';
import type { ItemStack } from '../../inventory/ItemInstance';
import { itemDefinition, itemIconKey } from '../../items/ItemCatalog';
import { sellPriceOf } from '../../items/ItemDefinition';
import { itemInfo } from '../../items/ItemInfoText';
import { clampSaleQuantity, type PurchaseError, type SaleError } from '../../shop/Purchase';
import { SHOPS, type ShopDefinition, type ShopId } from '../../shop/ShopDefinitions';
import { ShopService } from '../../shop/ShopService';
import { ChoiceDialog } from '../ChoiceDialog';
import { GoldDisplay } from '../hud/GoldDisplay';
import { formatGold, GOLD_DISPLAY } from '../hud/GoldIcon';
import { drawOutline, drawPanelFrame, drawSlotFrame, INV_COLORS } from '../inventory/inventoryTheme';
import { uiView } from '../layout/UiLayers';
import type { Rect } from '../passiveTree/PassiveTreeLayout';
import { FrameButton } from '../passiveTree/PassiveTreeWindow';
import { fitScale } from '../skills/SkillWindowLayout';
import { fitText } from '../text/fitText';
import { wrapText } from '../text/wrapText';
import { typo } from '../UITheme';
import { SHOP_LINE_HEIGHT, shopWindowLayout, type ShopWindowLayout } from './ShopWindowLayout';

interface RowView {
  itemId: string;
  icon: Phaser.GameObjects.Image;
  name: Phaser.GameObjects.Text;
  coin: Phaser.GameObjects.Image;
  price: Phaser.GameObjects.Text;
  /** Sell: "xN" (how many the slot holds). */
  count: Phaser.GameObjects.Text;
  zone: Phaser.GameObjects.Zone;
  /** Sell: the bag slot shown (-1 = none). */
  bagIndex: number;
}

export type ShopMode = 'buy' | 'sell';

/** A bag slot on the Sell list. */
interface SellEntry {
  bagIndex: number;
  stack: ItemStack;
}

/** A sale waiting for its confirmation (exactly what was confirmed is sold, once). */
interface PendingSale {
  bagIndex: number;
  itemId: string;
  quantity: number;
}

/** Most goods any shop lists (the window is built once for the largest shop; the Sell list pages by this many). */
const MAX_GOODS = Math.max(...Object.values(SHOPS).map((s) => s.items.length));

/**
 * An NPC shop (Inventory / Skill window style). Buy tab: the shop's goods in two columns with their price; a click
 * selects one and shows its details with BUY, which pays the Gold and puts the item in the bag (ShopService - all or
 * nothing). BUY is greyed out, with the reason under the price, when the Gold or the bag room is short.
 * Sell tab (a shop that buysItems): the bag's items, page by page, with how many each slot holds and the price for
 * one; a selected slot shows the quantity row (-, amount, +, MAX), the total, and SELL, which asks for confirmation
 * first and then sells exactly the confirmed amount, once (ShopService.sell - the items leave the bag and the Gold
 * comes in together). Items without a sell price (0 Gold) are listed but cannot be sold. CLOSE / Esc close. Modal: a
 * dim layer takes every click outside, so nothing reaches the world behind it.
 */
export class ShopWindow {
  private readonly root: Phaser.GameObjects.Container;
  private readonly blocker: Phaser.GameObjects.Rectangle;
  private readonly layout: ShopWindowLayout;
  private readonly title: Phaser.GameObjects.Text;
  private readonly buyTab: Phaser.GameObjects.Text;
  private readonly sellTab: Phaser.GameObjects.Text;
  private readonly captions: Phaser.GameObjects.Text[];
  private readonly hint: Phaser.GameObjects.Text;
  private readonly bag: Phaser.GameObjects.Text;
  private readonly marks: Phaser.GameObjects.Graphics;
  private readonly tabFrames: Phaser.GameObjects.Graphics;
  private readonly rows: RowView[];
  private readonly pageText: Phaser.GameObjects.Text;
  private readonly prevPage: FrameButton;
  private readonly nextPage: FrameButton;
  private readonly detailIcon: Phaser.GameObjects.Image;
  private readonly detailName: Phaser.GameObjects.Text;
  private readonly detailType: Phaser.GameObjects.Text;
  private readonly description: Phaser.GameObjects.Text[];
  private readonly priceLabel: Phaser.GameObjects.Text;
  private readonly priceCoin: Phaser.GameObjects.Image;
  private readonly priceValue: Phaser.GameObjects.Text;
  private readonly owned: Phaser.GameObjects.Text;
  private readonly problem: Phaser.GameObjects.Text;
  private readonly placeholder: Phaser.GameObjects.Text;
  private readonly valueFrame: Phaser.GameObjects.Graphics;
  private readonly qtyValue: Phaser.GameObjects.Text;
  private readonly qtyMinus: FrameButton;
  private readonly qtyPlus: FrameButton;
  private readonly qtyMax: FrameButton;
  private readonly totalLabel: Phaser.GameObjects.Text;
  private readonly totalCoin: Phaser.GameObjects.Image;
  private readonly totalValue: Phaser.GameObjects.Text;
  private readonly buyButton: FrameButton;
  private readonly sellButton: FrameButton;
  private readonly closeButton: FrameButton;
  private readonly gold: GoldDisplay;
  private readonly confirm: ChoiceDialog;
  private shop: ShopDefinition | null = null;
  private npcName = '';
  private open = false;
  private selectedId: string | null = null;
  private mode: ShopMode = 'buy';
  /** Sell: the selected bag slot (-1 = none), the amount to sell and the list page. */
  private sellSlot = -1;
  private quantity = 1;
  private page = 0;
  private pending: PendingSale | null = null;

  /** A purchase did not happen (GameUIScene shows why). */
  onProblem: ((problem: PurchaseError) => void) | null = null;
  /** A sale was made (GameUIScene announces it). */
  onSold: ((itemId: string, quantity: number, gold: number) => void) | null = null;
  /** A sale did not happen (GameUIScene shows why). */
  onSaleProblem: ((problem: SaleError) => void) | null = null;

  constructor(
    private readonly scene: Phaser.Scene,
    depth: number,
    private readonly character: CharacterData,
    private readonly touch = false,
  ) {
    const { width: sw, height: sh } = uiView(scene, 'windows');
    const L = shopWindowLayout(sw, sh, MAX_GOODS);
    this.layout = L;
    const [wx, wy, ww, wh] = L.window;
    this.blocker = scene.add.rectangle(0, 0, sw, sh, 0x000000, 0.55).setOrigin(0, 0).setDepth(depth).setInteractive();
    this.root = scene.add.container(wx, wy).setDepth(depth + 1);
    // taller than the view (a small mobile view): the whole window is scaled down to fit
    const fit = fitScale(wh, sh);
    if (fit < 1) this.root.setScale(fit).setPosition(Math.round((sw - ww * fit) / 2), 0);
    this.root.add(scene.add.zone(0, 0, ww, wh).setOrigin(0, 0).setInteractive());

    const g = scene.add.graphics();
    drawPanelFrame(g, [0, 0, ww, wh]);
    drawPanelFrame(g, L.title);
    const [tx, ty, tw, th] = L.title;
    g.fillStyle(INV_COLORS.red, 1);
    g.fillRect(tx + 12, ty + Math.floor(th / 2) - 2, 4, 4);
    const panels: Rect[] = [L.panels.list, L.panels.detail];
    for (const p of panels) {
      drawPanelFrame(g, p);
      g.fillStyle(INV_COLORS.dim, 1).fillRect(p[0] + L.caption.x, p[1] + L.caption.rule, p[2] - L.caption.x * 2, 1);
    }
    for (const r of L.rows) drawSlotFrame(g, offset(L.row.icon, r));
    drawSlotFrame(g, L.detail.icon);
    drawPanelFrame(g, L.footer);
    drawOutline(g, L.close, 0, INV_COLORS.red);
    // the tabs' frames follow the open tab (refresh)
    this.tabFrames = scene.add.graphics();
    this.marks = scene.add.graphics();
    this.root.add([g, this.tabFrames, this.marks]);

    this.title = scene.add.text(tx + 26, ty + Math.floor(th / 2), '', typo('section', INV_COLORS.lineText)).setOrigin(0, 0.5);
    this.gold = new GoldDisplay(scene, tx + tw - 12, ty + Math.floor((th - GOLD_DISPLAY.icon.size) / 2), 0, this.root);
    const [bx, by, bw, bh] = L.tabs.buy;
    this.buyTab = scene.add.text(bx + Math.floor(bw / 2), by + Math.floor(bh / 2), '', typo('button', INV_COLORS.lineText)).setOrigin(0.5);
    const [sx, sy, sw2, sh2] = L.tabs.sell;
    this.sellTab = scene.add.text(sx + Math.floor(sw2 / 2), sy + Math.floor(sh2 / 2), '', typo('button', PALETTE.slate)).setOrigin(0.5);
    const buyZone = tabZone(scene, L.tabs.buy, () => this.setMode('buy'));
    const sellZone = tabZone(scene, L.tabs.sell, () => this.setMode('sell'));
    this.captions = panels.map((p) => scene.add.text(p[0] + L.caption.x, p[1] + L.caption.y, '', typo('small', PALETTE.silver)));
    this.hint = scene.add.text(L.hint.x, L.hint.y, '', typo('small', PALETTE.slate)).setOrigin(0, 0.5);
    this.bag = scene.add.text(L.bag.right, L.bag.y, '', typo('small', PALETTE.silver)).setOrigin(1, 0.5);
    this.root.add([this.title, this.buyTab, this.sellTab, buyZone, sellZone, ...this.captions, this.hint, this.bag]);

    this.rows = L.rows.map((r) => {
      const [ix, iy, iw, ih] = offset(L.row.icon, r);
      const icon = scene.add.image(ix + Math.floor(iw / 2), iy + Math.floor(ih / 2), '__DEFAULT');
      const name = scene.add.text(r[0] + L.row.textX, r[1] + L.row.nameY, '', typo('label', INV_COLORS.lineText));
      const coin = scene.add.image(r[0] + L.row.textX, r[1] + L.row.priceY + 2, GOLD_DISPLAY.icon.key).setOrigin(0, 0);
      const price = scene.add.text(r[0] + L.row.textX + GOLD_DISPLAY.icon.size + GOLD_DISPLAY.gap, r[1] + L.row.priceY - 2, '', typo('small', GOLD_DISPLAY.textColor));
      const count = scene.add.text(r[0] + r[2] - 6, r[1] + L.row.nameY, '', typo('small', PALETTE.silver)).setOrigin(1, 0);
      const zone = scene.add.zone(r[0], r[1], r[2], r[3]).setOrigin(0, 0).setInteractive({ useHandCursor: true });
      const row: RowView = { itemId: '', icon, name, coin, price, count, zone, bagIndex: -1 };
      // a press that began on the row (the click that opened the shop never selects what lies under it)
      let pressed = false;
      zone.on('pointerdown', () => (pressed = true));
      zone.on('pointerout', () => (pressed = false));
      zone.on('pointerup', (p: Phaser.Input.Pointer) => {
        if (pressed && p.button === 0 && row.itemId) {
          if (this.mode === 'sell') this.selectSlot(row.bagIndex);
          else this.select(row.itemId);
        }
        pressed = false;
      });
      this.root.add([icon, name, coin, price, count, zone]);
      return row;
    });
    // Sell list pages, on the list's caption row
    const P = L.pager;
    this.pageText = scene.add.text(P.textX, P.textY, '', typo('small', PALETTE.silver)).setOrigin(0.5);
    this.root.add(this.pageText);
    this.prevPage = new FrameButton(scene, this.root, P.prev, INV_COLORS.lineText, () => this.turnPage(-1));
    this.nextPage = new FrameButton(scene, this.root, P.next, INV_COLORS.lineText, () => this.turnPage(1));
    this.prevPage.label.setText('<');
    this.nextPage.label.setText('>');

    const D = L.detail;
    this.detailIcon = scene.add.image(D.icon[0] + Math.floor(D.icon[2] / 2), D.icon[1] + Math.floor(D.icon[3] / 2), '__DEFAULT');
    this.detailName = scene.add.text(D.textX, D.nameY, '', typo('section', INV_COLORS.lineText));
    this.detailType = scene.add.text(D.textX, D.typeY, '', typo('small', PALETTE.silver));
    this.description = [0, 1].map((i) => scene.add.text(D.icon[0], D.descriptionY + i * SHOP_LINE_HEIGHT, '', typo('small', PALETTE.pale)));
    this.priceLabel = scene.add.text(D.icon[0], D.priceY, '', typo('small', PALETTE.silver));
    this.priceCoin = scene.add.image(0, D.priceY + 2, GOLD_DISPLAY.icon.key).setOrigin(0, 0);
    this.priceValue = scene.add.text(0, D.priceY - 1, '', typo('label', GOLD_DISPLAY.textColor));
    this.owned = scene.add.text(D.icon[0] + 190, D.priceY, '', typo('small', PALETTE.silver));
    this.problem = scene.add.text(D.icon[0], D.problemY, '', typo('small', INV_COLORS.redText));
    const [dx, dy, dw, dh] = L.panels.detail;
    this.placeholder = scene.add.text(dx + Math.floor(dw / 2), dy + Math.floor(dh / 2), '', typo('small', PALETTE.slate)).setOrigin(0.5);
    // Sell: the quantity row (-, amount, +, MAX) and the total
    const Q = D.qty;
    const middle = Q.value[1] + Math.floor(Q.value[3] / 2);
    const valueFrame = scene.add.graphics();
    drawOutline(valueFrame, Q.value, 0, INV_COLORS.dim);
    for (const r of [Q.minus, Q.plus, Q.max]) drawOutline(valueFrame, r, 0, INV_COLORS.line);
    this.qtyValue = scene.add.text(Q.value[0] + Math.floor(Q.value[2] / 2), middle, '', typo('label', INV_COLORS.lineText)).setOrigin(0.5);
    this.totalLabel = scene.add.text(Q.totalX, middle, '', typo('small', PALETTE.silver)).setOrigin(0, 0.5);
    this.totalCoin = scene.add.image(0, middle, GOLD_DISPLAY.icon.key).setOrigin(0, 0.5);
    this.totalValue = scene.add.text(0, middle, '', typo('label', GOLD_DISPLAY.textColor)).setOrigin(0, 0.5);
    this.valueFrame = valueFrame;
    this.root.add([this.detailIcon, this.detailName, this.detailType, ...this.description, this.priceLabel, this.priceCoin, this.priceValue, this.owned, this.problem, this.placeholder]);
    this.root.add([valueFrame, this.qtyValue, this.totalLabel, this.totalCoin, this.totalValue]);
    this.qtyMinus = new FrameButton(scene, this.root, Q.minus, INV_COLORS.lineText, () => this.setQuantity(this.quantity - 1));
    this.qtyPlus = new FrameButton(scene, this.root, Q.plus, INV_COLORS.lineText, () => this.setQuantity(this.quantity + 1));
    this.qtyMax = new FrameButton(scene, this.root, Q.max, INV_COLORS.lineText, () => this.setQuantity(Number.MAX_SAFE_INTEGER));
    this.qtyMinus.label.setText('-');
    this.qtyPlus.label.setText('+');
    this.buyButton = new FrameButton(scene, this.root, D.button, INV_COLORS.lineText, () => this.buy());
    this.sellButton = new FrameButton(scene, this.root, D.button, INV_COLORS.lineText, () => this.askSell());
    this.closeButton = new FrameButton(scene, this.root, L.close, INV_COLORS.redText, () => this.close());
    // the sale confirmation, above the shop
    this.confirm = new ChoiceDialog(scene, depth + 4);

    // Gold or items changed anywhere (this purchase or sale, a kill, the Inventory): prices, buttons and lists follow
    const offGold = GoldService.onChange((c) => c === this.character && this.open && this.refresh());
    const offItems = InventoryService.onChange((c) => c === this.character && this.open && this.refresh());
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      offGold();
      offItems();
    });
    localize(scene, () => this.refresh());
    this.setVisible(false);
  }

  get isOpen(): boolean {
    return this.open;
  }

  /** The shop shown now (null = closed). */
  get shopId(): ShopId | null {
    return this.open ? (this.shop?.id ?? null) : null;
  }

  /** The shopkeeper's name in the title. */
  get npcLabel(): string {
    return this.npcName;
  }

  /** The item whose details are shown on the Buy tab (null = none). */
  get selected(): string | null {
    return this.selectedId;
  }

  /** BUY's click zone while it is offered (tests, tutorial targets). */
  get buyZone(): Phaser.GameObjects.Zone | null {
    return this.open && this.mode === 'buy' && this.selectedId ? this.buyButton.zone : null;
  }

  /** SELL's click zone while it is offered (tests). */
  get sellZone(): Phaser.GameObjects.Zone | null {
    return this.open && this.mode === 'sell' && this.sellSlot >= 0 ? this.sellButton.zone : null;
  }

  /** The open tab. */
  get currentMode(): ShopMode {
    return this.mode;
  }

  /** Sell: the selected bag slot (-1 = none), the amount to sell and the list page. */
  get sellSelection(): { bagIndex: number; quantity: number; page: number } {
    return { bagIndex: this.sellSlot, quantity: this.quantity, page: this.page };
  }

  /** The sale confirmation is shown. */
  get isConfirming(): boolean {
    return this.confirm.isOpen;
  }

  /** Opens a shop on its Buy tab, the first item selected. */
  show(shopId: ShopId, npcName: string): void {
    this.shop = SHOPS[shopId];
    this.npcName = npcName;
    this.selectedId = this.shop.items[0]?.itemId ?? null;
    this.mode = 'buy';
    this.sellSlot = -1;
    this.quantity = 1;
    this.page = 0;
    this.pending = null;
    this.setVisible(true);
    this.refresh();
  }

  close(): void {
    if (!this.open) return;
    this.selectedId = null;
    this.pending = null;
    this.confirm.close();
    for (const b of [this.buyButton, this.sellButton, this.closeButton]) b.resetHover();
    this.setVisible(false);
  }

  select(itemId: string): void {
    if (!this.shop?.items.some((l) => l.itemId === itemId)) return;
    this.selectedId = itemId;
    this.refresh();
  }

  /** Opens the Buy or the Sell tab (Sell only in a shop that buys items). */
  setMode(mode: ShopMode): void {
    if (!this.open || !this.shop || mode === this.mode || this.confirm.isOpen) return;
    if (mode === 'sell' && !this.shop.buysItems) return;
    this.mode = mode;
    this.page = 0;
    this.quantity = 1;
    this.sellSlot = mode === 'sell' ? (this.sellEntries()[0]?.bagIndex ?? -1) : -1;
    this.buyButton.resetHover();
    this.sellButton.resetHover();
    this.refresh();
  }

  /** Sell: selects a bag slot (the amount starts at 1). */
  selectSlot(bagIndex: number): void {
    if (!this.open || this.mode !== 'sell' || !this.stackAt(bagIndex)) return;
    if (bagIndex !== this.sellSlot) this.quantity = 1;
    this.sellSlot = bagIndex;
    this.refresh();
  }

  /** Sell: the amount, kept between 1 and what the slot holds. */
  setQuantity(quantity: number): void {
    const stack = this.stackAt(this.sellSlot);
    if (!this.open || this.mode !== 'sell' || !stack) return;
    this.quantity = clampSaleQuantity(quantity, stack.quantity);
    this.refresh();
  }

  /** BUY: one of the selected item (the rules decide; a refusal is reported). */
  buy(): void {
    const { shop, selectedId } = this;
    if (!this.open || this.mode !== 'buy' || !shop || !selectedId) return;
    const problem = ShopService.buy(this.character, shop.id, selectedId);
    if (problem) this.onProblem?.(problem);
    this.refresh();
  }

  /** SELL: asks to confirm exactly this sale (nothing changes yet). */
  askSell(): void {
    const { shop } = this;
    const stack = this.stackAt(this.sellSlot);
    if (!this.open || this.mode !== 'sell' || !shop || !stack || this.pending || this.confirm.isOpen) return;
    const sale: PendingSale = { bagIndex: this.sellSlot, itemId: stack.itemId, quantity: this.quantity };
    const problem = ShopService.saleProblem(this.character, shop.id, sale.bagIndex, sale.itemId, sale.quantity);
    if (problem) {
      this.onSaleProblem?.(problem);
      this.refresh();
      return;
    }
    this.pending = sale;
    const gold = sellPriceOf(itemDefinition(sale.itemId)) * sale.quantity;
    this.confirm.show({
      title: t('shop.confirmTitle'),
      lines: [t('shop.confirmLine', { name: labels.itemName(sale.itemId), quantity: sale.quantity, gold: formatGold(gold) })],
      choices: [
        { label: t('shop.confirm'), onChoose: () => this.confirmSell() },
        { label: t('shop.cancel'), tone: 'quiet', onChoose: () => this.cancelSell() },
      ],
    });
    this.refresh();
  }

  /** The confirmation's SELL: the pending sale happens once (the rules check the slot again first). */
  confirmSell(): void {
    const sale = this.pending;
    this.pending = null;
    this.confirm.close();
    if (!sale || !this.open || !this.shop) return;
    const gold = sellPriceOf(itemDefinition(sale.itemId)) * sale.quantity;
    const problem = ShopService.sell(this.character, this.shop.id, sale.bagIndex, sale.itemId, sale.quantity);
    if (problem) this.onSaleProblem?.(problem);
    else this.onSold?.(sale.itemId, sale.quantity, gold);
    this.quantity = 1;
    this.refresh();
  }

  /** The confirmation's CANCEL: nothing is sold. */
  cancelSell(): void {
    this.pending = null;
    this.confirm.close();
    if (this.open) this.refresh();
  }

  refresh(): void {
    const shop = this.shop;
    const selling = this.mode === 'sell';
    this.title.setText(this.npcName ? `${t('shop.title')}  ·  ${this.npcName}` : t('shop.title'));
    this.gold.set(GoldService.get(this.character));
    this.buyTab.setText(t('shop.buy')).setColor(selling ? PALETTE.silver : INV_COLORS.lineText);
    this.sellTab.setText(t('shop.sell')).setColor(!shop?.buysItems ? PALETTE.slate : selling ? INV_COLORS.lineText : PALETTE.silver);
    this.drawTabs();
    this.captions[1].setText(t('shop.detailTitle'));
    this.hint.setText(t(this.touch ? 'shop.keysTouch' : 'shop.keys'));
    const used = InventoryService.state(this.character).bag.filter((s) => s !== null).length;
    this.bag.setText(t('shop.bag', { used, total: INVENTORY_SLOT_COUNT }));
    this.closeButton.label.setText(t('shop.close'));
    this.buyButton.label.setText(t('shop.buyButton'));
    this.sellButton.label.setText(t('shop.sellButton'));
    this.qtyMax.label.setText(t('shop.max'));
    this.marks.clear();
    if (selling) this.refreshSellList();
    else this.refreshBuyList();
    this.showDetail();
  }

  // ---------------------------------------------------------------------------------------------

  private refreshBuyList(): void {
    const L = this.layout;
    const shop = this.shop;
    this.captions[0].setText(t('shop.listTitle'));
    this.pageText.setVisible(false);
    this.prevPage.setVisible(false);
    this.nextPage.setVisible(false);
    const nameWidth = L.rows[0] ? L.rows[0][2] - L.row.textX - 6 : 0;
    this.rows.forEach((row, i) => {
      const listing = shop?.items[i] ?? null;
      row.itemId = listing?.itemId ?? '';
      row.bagIndex = -1;
      const shown = this.open && listing !== null;
      for (const o of [row.icon, row.name, row.coin, row.price]) o.setVisible(shown);
      row.count.setVisible(false);
      if (row.zone.input) row.zone.input.enabled = shown;
      if (!listing) return;
      const key = itemIconKey(listing.itemId);
      if (this.scene.textures.exists(key)) row.icon.setTexture(key);
      fitText(row.name, labels.itemName(listing.itemId), nameWidth);
      row.price.setText(formatGold(listing.price));
      if (listing.itemId === this.selectedId) drawOutline(this.marks, L.rows[i]!, 0, INV_COLORS.red);
    });
    // BUY's frame: bright when it can be used, dim when the Gold or the bag room is short
    const selected = shop?.items.some((l) => l.itemId === this.selectedId) ?? false;
    if (this.open && selected && shop && this.selectedId) {
      const ok = ShopService.problem(this.character, shop.id, this.selectedId) === null;
      drawOutline(this.marks, L.detail.button, 0, ok ? INV_COLORS.line : INV_COLORS.dim);
    }
  }

  private refreshSellList(): void {
    const L = this.layout;
    const entries = this.sellEntries();
    const perPage = this.rows.length;
    // the selected slot was emptied (a sale, the Inventory): the next item in the bag takes its place
    if (!entries.some((e) => e.bagIndex === this.sellSlot)) {
      const next = entries.find((e) => e.bagIndex > this.sellSlot) ?? entries[entries.length - 1];
      this.sellSlot = next?.bagIndex ?? -1;
      this.quantity = 1;
      const at = entries.findIndex((e) => e.bagIndex === this.sellSlot);
      if (at >= 0) this.page = Math.floor(at / perPage);
    }
    const stack = this.stackAt(this.sellSlot);
    if (stack) this.quantity = clampSaleQuantity(this.quantity, stack.quantity);
    const pages = Math.max(1, Math.ceil(entries.length / perPage));
    this.page = Math.min(Math.max(0, this.page), pages - 1);
    this.captions[0].setText(entries.length ? t('shop.sellListTitle') : t('shop.sellEmpty'));
    const paged = this.open && pages > 1;
    this.pageText.setVisible(paged).setText(t('shop.page', { page: this.page + 1, pages }));
    this.prevPage.setVisible(paged);
    this.nextPage.setVisible(paged);
    this.prevPage.setEnabled(this.page > 0);
    this.nextPage.setEnabled(this.page < pages - 1);
    const shown = entries.slice(this.page * perPage, (this.page + 1) * perPage);
    this.rows.forEach((row, i) => {
      const entry = shown[i] ?? null;
      row.itemId = entry?.stack.itemId ?? '';
      row.bagIndex = entry?.bagIndex ?? -1;
      const visible = this.open && entry !== null;
      for (const o of [row.icon, row.name, row.coin, row.price, row.count]) o.setVisible(visible);
      if (row.zone.input) row.zone.input.enabled = visible;
      if (!entry) return;
      const key = itemIconKey(entry.stack.itemId);
      if (this.scene.textures.exists(key)) row.icon.setTexture(key);
      row.count.setText(`x${entry.stack.quantity}`);
      const nameWidth = L.rows[i]![2] - L.row.textX - 10 - Math.ceil(row.count.width);
      fitText(row.name, labels.itemName(entry.stack.itemId), nameWidth);
      row.price.setText(formatGold(sellPriceOf(itemDefinition(entry.stack.itemId))));
      if (entry.bagIndex === this.sellSlot) drawOutline(this.marks, L.rows[i]!, 0, INV_COLORS.red);
    });
    // SELL's frame: bright when the sale can be made
    if (this.open && stack && this.shop) {
      const ok = ShopService.saleProblem(this.character, this.shop.id, this.sellSlot, stack.itemId, this.quantity) === null;
      drawOutline(this.marks, L.detail.button, 0, ok ? INV_COLORS.line : INV_COLORS.dim);
    }
  }

  private turnPage(step: number): void {
    if (!this.open || this.mode !== 'sell') return;
    this.page += step;
    this.refresh();
  }

  /** The bag's items, in bag order. */
  private sellEntries(): SellEntry[] {
    const entries: SellEntry[] = [];
    InventoryService.state(this.character).bag.forEach((stack, bagIndex) => {
      if (stack) entries.push({ bagIndex, stack });
    });
    return entries;
  }

  private stackAt(bagIndex: number): ItemStack | null {
    return bagIndex >= 0 ? (InventoryService.state(this.character).bag[bagIndex] ?? null) : null;
  }

  /** The open tab is raised with a red frame; the other is dim. */
  private drawTabs(): void {
    const L = this.layout;
    const g = this.tabFrames.clear();
    const opened = this.mode === 'sell' ? L.tabs.sell : L.tabs.buy;
    const other = this.mode === 'sell' ? L.tabs.buy : L.tabs.sell;
    g.fillStyle(INV_COLORS.fill, 1).fillRect(other[0], other[1], other[2], other[3]);
    drawOutline(g, other, 0, INV_COLORS.dim);
    g.fillStyle(INV_COLORS.body, 1).fillRect(opened[0], opened[1], opened[2], opened[3]);
    drawOutline(g, opened, 0, INV_COLORS.red);
  }

  private showDetail(): void {
    const D = this.layout.detail;
    const selling = this.mode === 'sell';
    const sellStack = selling ? this.stackAt(this.sellSlot) : null;
    const listing = selling ? null : (this.shop?.items.find((l) => l.itemId === this.selectedId) ?? null);
    const itemId = selling ? (sellStack?.itemId ?? null) : (listing?.itemId ?? null);
    const info = itemId ? itemInfo(itemId) : null;
    const shown = this.open && info !== null;
    const parts = [this.detailIcon, this.detailName, this.detailType, ...this.description, this.priceLabel, this.priceCoin, this.priceValue, this.owned, this.problem];
    for (const p of parts) p.setVisible(shown);
    for (const p of [this.valueFrame, this.qtyValue, this.totalLabel, this.totalCoin, this.totalValue]) p.setVisible(shown && selling);
    for (const b of [this.qtyMinus, this.qtyPlus, this.qtyMax]) b.setVisible(shown && selling);
    this.placeholder.setVisible(this.open && info === null).setText(selling ? t('shop.sellEmpty') : t('shop.select'));
    this.buyButton.setVisible(shown && !selling);
    this.sellButton.setVisible(shown && selling);
    if (!itemId || !info || !this.shop) return;
    const key = itemIconKey(itemId);
    if (this.scene.textures.exists(key)) this.detailIcon.setTexture(key);
    const textWidth = D.textWidth - (D.textX - D.icon[0]);
    fitText(this.detailName, info.name, textWidth);
    fitText(this.detailType, info.type, textWidth);
    const lines = this.wrap(info.description, D.textWidth);
    this.description.forEach((text, i) => {
      const more = i === this.description.length - 1 && lines.length > this.description.length;
      fitText(text, (lines[i] ?? '').trimEnd() + (more ? '..' : ''), D.textWidth);
    });
    this.priceLabel.setText(selling ? t('shop.sellPrice') : t('shop.price'));
    const coinX = D.icon[0] + Math.ceil(this.priceLabel.width) + 6;
    this.priceCoin.setX(coinX);
    const unit = selling ? sellPriceOf(itemDefinition(itemId)) : (listing?.price ?? 0);
    this.priceValue.setX(coinX + GOLD_DISPLAY.icon.size + GOLD_DISPLAY.gap).setText(selling ? `${formatGold(unit)} ${t('shop.perItem')}` : formatGold(unit));
    if (!sellStack) {
      this.owned.setText(t('shop.owned', { count: itemCount(this.character.inventory, itemId) }));
      const problem = ShopService.problem(this.character, this.shop.id, itemId);
      this.problem.setText(problem === 'notEnoughGold' ? t('shop.notEnoughGold') : problem === 'bagFull' ? t('shop.bagFull') : '');
      this.buyButton.setEnabled(problem === null);
      return;
    }
    this.owned.setText(t('shop.inStack', { count: sellStack.quantity }));
    this.qtyValue.setText(String(this.quantity));
    this.qtyMinus.setEnabled(this.quantity > 1);
    this.qtyPlus.setEnabled(this.quantity < sellStack.quantity);
    this.qtyMax.setEnabled(this.quantity < sellStack.quantity);
    this.totalLabel.setText(t('shop.total'));
    const totalCoinX = D.qty.totalX + Math.ceil(this.totalLabel.width) + 6;
    this.totalCoin.setX(totalCoinX);
    this.totalValue.setX(totalCoinX + GOLD_DISPLAY.icon.size + GOLD_DISPLAY.gap).setText(formatGold(unit * this.quantity));
    const problem = ShopService.saleProblem(this.character, this.shop.id, this.sellSlot, sellStack.itemId, this.quantity);
    this.problem.setText(problem === 'noPrice' ? t('shop.noPrice') : problem === 'goldFull' ? t('notifications.goldFull') : '');
    this.sellButton.setEnabled(problem === null && this.pending === null);
  }

  private wrap(value: string, width: number): string[] {
    const like = this.description[0]!;
    const { canvas, context, style } = like;
    style.syncFont(canvas, context);
    return value.split('\n').flatMap((line) => wrapText(line, width, (s) => context.measureText(s).width));
  }

  private setVisible(visible: boolean): void {
    this.open = visible;
    this.root.setVisible(visible);
    this.blocker.setVisible(visible);
    if (visible) this.blocker.setInteractive();
    else this.blocker.disableInteractive();
    this.root.each((child: Phaser.GameObjects.GameObject) => {
      if (child.input) child.input.enabled = visible;
    });
  }
}

/** A tab's click zone: it acts on a press that began on it. */
function tabZone(scene: Phaser.Scene, [x, y, w, h]: Rect, onClick: () => void): Phaser.GameObjects.Zone {
  const zone = scene.add.zone(x, y, w, h).setOrigin(0, 0).setInteractive({ useHandCursor: true });
  let pressed = false;
  zone.on('pointerdown', () => (pressed = true));
  zone.on('pointerout', () => (pressed = false));
  zone.on('pointerup', (p: Phaser.Input.Pointer) => {
    if (pressed && p.button === 0) onClick();
    pressed = false;
  });
  return zone;
}

/** A rect given relative to `base`'s top-left corner, in base's coordinate space. */
function offset([x, y, w, h]: Rect, base: Rect): Rect {
  return [base[0] + x, base[1] + y, w, h];
}
