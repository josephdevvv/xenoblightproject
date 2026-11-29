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
import { itemIconKey } from '../../items/ItemCatalog';
import { itemInfo } from '../../items/ItemInfoText';
import type { PurchaseError } from '../../shop/Purchase';
import { SHOPS, type ShopDefinition, type ShopId } from '../../shop/ShopDefinitions';
import { ShopService } from '../../shop/ShopService';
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
  zone: Phaser.GameObjects.Zone;
}

/** Most goods any shop lists (the window is built once for the largest shop). */
const MAX_GOODS = Math.max(...Object.values(SHOPS).map((s) => s.items.length));

/**
 * An NPC shop (Inventory / Skill window style). Buy tab: the shop's goods in two columns with their price; a click
 * selects one and shows its details with BUY, which pays the Gold and puts the item in the bag (ShopService - all or
 * nothing). BUY is greyed out, with the reason under the price, when the Gold or the bag room is short. The Sell tab
 * is a disabled mock-up (selling is not designed yet). CLOSE / Esc close. Modal: a dim layer takes every click
 * outside, so nothing reaches the world behind it.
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
  private readonly rows: RowView[];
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
  private readonly buyButton: FrameButton;
  private readonly closeButton: FrameButton;
  private readonly gold: GoldDisplay;
  private shop: ShopDefinition | null = null;
  private npcName = '';
  private open = false;
  private selectedId: string | null = null;

  /** A purchase did not happen (GameUIScene shows why). */
  onProblem: ((problem: PurchaseError) => void) | null = null;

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
    // tabs: Buy is the open tab; Sell is drawn disabled
    const [bx, by, bw, bh] = L.tabs.buy;
    g.fillStyle(INV_COLORS.body, 1).fillRect(bx, by, bw, bh);
    drawOutline(g, L.tabs.buy, 0, INV_COLORS.red);
    g.fillStyle(INV_COLORS.fill, 1).fillRect(L.tabs.sell[0], L.tabs.sell[1], L.tabs.sell[2], L.tabs.sell[3]);
    drawOutline(g, L.tabs.sell, 0, INV_COLORS.dim);
    const panels: Rect[] = [L.panels.list, L.panels.detail];
    for (const p of panels) {
      drawPanelFrame(g, p);
      g.fillStyle(INV_COLORS.dim, 1).fillRect(p[0] + L.caption.x, p[1] + L.caption.rule, p[2] - L.caption.x * 2, 1);
    }
    for (const r of L.rows) drawSlotFrame(g, offset(L.row.icon, r));
    drawSlotFrame(g, L.detail.icon);
    drawPanelFrame(g, L.footer);
    drawOutline(g, L.close, 0, INV_COLORS.red);
    this.marks = scene.add.graphics();
    this.root.add([g, this.marks]);

    this.title = scene.add.text(tx + 26, ty + Math.floor(th / 2), '', typo('section', INV_COLORS.lineText)).setOrigin(0, 0.5);
    this.gold = new GoldDisplay(scene, tx + tw - 12, ty + Math.floor((th - GOLD_DISPLAY.icon.size) / 2), 0, this.root);
    this.buyTab = scene.add.text(bx + Math.floor(bw / 2), by + Math.floor(bh / 2), '', typo('button', INV_COLORS.lineText)).setOrigin(0.5);
    const [sx, sy, sw2, sh2] = L.tabs.sell;
    this.sellTab = scene.add.text(sx + Math.floor(sw2 / 2), sy + Math.floor(sh2 / 2), '', typo('button', PALETTE.slate)).setOrigin(0.5);
    // the Sell tab takes its clicks (nothing happens) so they never select something behind it
    const sellZone = scene.add.zone(sx, sy, sw2, sh2).setOrigin(0, 0).setInteractive();
    this.captions = panels.map((p) => scene.add.text(p[0] + L.caption.x, p[1] + L.caption.y, '', typo('small', PALETTE.silver)));
    this.hint = scene.add.text(L.hint.x, L.hint.y, '', typo('small', PALETTE.slate)).setOrigin(0, 0.5);
    this.bag = scene.add.text(L.bag.right, L.bag.y, '', typo('small', PALETTE.silver)).setOrigin(1, 0.5);
    this.root.add([this.title, this.buyTab, this.sellTab, sellZone, ...this.captions, this.hint, this.bag]);

    this.rows = L.rows.map((r) => {
      const [ix, iy, iw, ih] = offset(L.row.icon, r);
      const icon = scene.add.image(ix + Math.floor(iw / 2), iy + Math.floor(ih / 2), '__DEFAULT');
      const name = scene.add.text(r[0] + L.row.textX, r[1] + L.row.nameY, '', typo('label', INV_COLORS.lineText));
      const coin = scene.add.image(r[0] + L.row.textX, r[1] + L.row.priceY + 2, GOLD_DISPLAY.icon.key).setOrigin(0, 0);
      const price = scene.add.text(r[0] + L.row.textX + GOLD_DISPLAY.icon.size + GOLD_DISPLAY.gap, r[1] + L.row.priceY - 2, '', typo('small', GOLD_DISPLAY.textColor));
      const zone = scene.add.zone(r[0], r[1], r[2], r[3]).setOrigin(0, 0).setInteractive({ useHandCursor: true });
      const row: RowView = { itemId: '', icon, name, coin, price, zone };
      // a press that began on the row (the click that opened the shop never selects what lies under it)
      let pressed = false;
      zone.on('pointerdown', () => (pressed = true));
      zone.on('pointerout', () => (pressed = false));
      zone.on('pointerup', (p: Phaser.Input.Pointer) => {
        if (pressed && p.button === 0 && row.itemId) this.select(row.itemId);
        pressed = false;
      });
      this.root.add([icon, name, coin, price, zone]);
      return row;
    });

    const D = L.detail;
    this.detailIcon = scene.add.image(D.icon[0] + Math.floor(D.icon[2] / 2), D.icon[1] + Math.floor(D.icon[3] / 2), '__DEFAULT');
    this.detailName = scene.add.text(D.textX, D.nameY, '', typo('section', INV_COLORS.lineText));
    this.detailType = scene.add.text(D.textX, D.typeY, '', typo('small', PALETTE.silver));
    this.description = [0, 1].map((i) => scene.add.text(D.icon[0], D.descriptionY + i * SHOP_LINE_HEIGHT, '', typo('small', PALETTE.pale)));
    this.priceLabel = scene.add.text(D.icon[0], D.priceY, '', typo('small', PALETTE.silver));
    this.priceCoin = scene.add.image(0, D.priceY + 2, GOLD_DISPLAY.icon.key).setOrigin(0, 0);
    this.priceValue = scene.add.text(0, D.priceY - 1, '', typo('label', GOLD_DISPLAY.textColor));
    this.owned = scene.add.text(D.icon[0] + 150, D.priceY, '', typo('small', PALETTE.silver));
    this.problem = scene.add.text(D.icon[0], D.problemY, '', typo('small', INV_COLORS.redText));
    const [dx, dy, dw, dh] = L.panels.detail;
    this.placeholder = scene.add.text(dx + Math.floor(dw / 2), dy + Math.floor(dh / 2), '', typo('small', PALETTE.slate)).setOrigin(0.5);
    this.root.add([this.detailIcon, this.detailName, this.detailType, ...this.description, this.priceLabel, this.priceCoin, this.priceValue, this.owned, this.problem, this.placeholder]);
    this.buyButton = new FrameButton(scene, this.root, D.button, INV_COLORS.lineText, () => this.buy());
    this.closeButton = new FrameButton(scene, this.root, L.close, INV_COLORS.redText, () => this.close());

    // Gold or items changed anywhere (this purchase, a kill, the Inventory): prices, BUY and the bag line follow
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

  /** The item whose details are shown (null = none). */
  get selected(): string | null {
    return this.selectedId;
  }

  /** BUY's click zone while it is offered (tests, tutorial targets). */
  get buyZone(): Phaser.GameObjects.Zone | null {
    return this.open && this.selectedId ? this.buyButton.zone : null;
  }

  /** Opens a shop on its Buy tab, the first item selected. */
  show(shopId: ShopId, npcName: string): void {
    this.shop = SHOPS[shopId];
    this.npcName = npcName;
    this.selectedId = this.shop.items[0]?.itemId ?? null;
    this.setVisible(true);
    this.refresh();
  }

  close(): void {
    if (!this.open) return;
    this.selectedId = null;
    this.buyButton.resetHover();
    this.closeButton.resetHover();
    this.setVisible(false);
  }

  select(itemId: string): void {
    if (!this.shop?.items.some((l) => l.itemId === itemId)) return;
    this.selectedId = itemId;
    this.refresh();
  }

  /** BUY: one of the selected item (the rules decide; a refusal is reported). */
  buy(): void {
    const { shop, selectedId } = this;
    if (!this.open || !shop || !selectedId) return;
    const problem = ShopService.buy(this.character, shop.id, selectedId);
    if (problem) this.onProblem?.(problem);
    this.refresh();
  }

  refresh(): void {
    const L = this.layout;
    const shop = this.shop;
    this.title.setText(this.npcName ? `${t('shop.title')}  ·  ${this.npcName}` : t('shop.title'));
    this.gold.set(GoldService.get(this.character));
    this.buyTab.setText(t('shop.buy'));
    this.sellTab.setText(t('shop.sell'));
    this.captions[0].setText(t('shop.listTitle'));
    this.captions[1].setText(t('shop.detailTitle'));
    this.hint.setText(t(this.touch ? 'shop.keysTouch' : 'shop.keys'));
    const used = InventoryService.state(this.character).bag.filter((s) => s !== null).length;
    this.bag.setText(t('shop.bag', { used, total: INVENTORY_SLOT_COUNT }));
    this.closeButton.label.setText(t('shop.close'));
    this.buyButton.label.setText(t('shop.buyButton'));
    const nameWidth = L.rows[0] ? L.rows[0][2] - L.row.textX - 6 : 0;
    this.marks.clear();
    this.rows.forEach((row, i) => {
      const listing = shop?.items[i] ?? null;
      row.itemId = listing?.itemId ?? '';
      const shown = this.open && listing !== null;
      for (const o of [row.icon, row.name, row.coin, row.price]) o.setVisible(shown);
      if (row.zone.input) row.zone.input.enabled = shown;
      if (!listing) return;
      const key = itemIconKey(listing.itemId);
      if (this.scene.textures.exists(key)) row.icon.setTexture(key);
      fitText(row.name, labels.itemName(listing.itemId), nameWidth);
      row.price.setText(formatGold(listing.price));
      if (listing.itemId === this.selectedId) drawOutline(this.marks, L.rows[i], 0, INV_COLORS.red);
    });
    // BUY's frame: bright when it can be used, dim when the Gold or the bag room is short
    const selected = this.shop?.items.some((l) => l.itemId === this.selectedId) ?? false;
    if (this.open && selected && this.shop && this.selectedId) {
      const ok = ShopService.problem(this.character, this.shop.id, this.selectedId) === null;
      drawOutline(this.marks, L.detail.button, 0, ok ? INV_COLORS.line : INV_COLORS.dim);
    }
    this.showDetail();
  }

  // ---------------------------------------------------------------------------------------------

  private showDetail(): void {
    const D = this.layout.detail;
    const listing = this.shop?.items.find((l) => l.itemId === this.selectedId) ?? null;
    const info = listing ? itemInfo(listing.itemId) : null;
    const parts = [this.detailIcon, this.detailName, this.detailType, ...this.description, this.priceLabel, this.priceCoin, this.priceValue, this.owned, this.problem];
    for (const p of parts) p.setVisible(this.open && info !== null);
    this.placeholder.setVisible(this.open && info === null).setText(t('shop.select'));
    this.buyButton.setVisible(this.open && info !== null);
    if (!listing || !info || !this.shop) return;
    const key = itemIconKey(listing.itemId);
    if (this.scene.textures.exists(key)) this.detailIcon.setTexture(key);
    const textWidth = D.textWidth - (D.textX - D.icon[0]);
    fitText(this.detailName, info.name, textWidth);
    fitText(this.detailType, info.type, textWidth);
    const lines = this.wrap(info.description, D.textWidth);
    this.description.forEach((text, i) => {
      const more = i === this.description.length - 1 && lines.length > this.description.length;
      fitText(text, (lines[i] ?? '').trimEnd() + (more ? '..' : ''), D.textWidth);
    });
    this.priceLabel.setText(`${t('shop.price')}`);
    const coinX = D.icon[0] + Math.ceil(this.priceLabel.width) + 6;
    this.priceCoin.setX(coinX);
    this.priceValue.setX(coinX + GOLD_DISPLAY.icon.size + GOLD_DISPLAY.gap).setText(formatGold(listing.price));
    this.owned.setText(t('shop.owned', { count: itemCount(this.character.inventory, listing.itemId) }));
    const problem = ShopService.problem(this.character, this.shop.id, listing.itemId);
    this.problem.setText(problem === 'notEnoughGold' ? t('shop.notEnoughGold') : problem === 'bagFull' ? t('shop.bagFull') : '');
    this.buyButton.setEnabled(problem === null);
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

/** A rect given relative to `base`'s top-left corner, in base's coordinate space. */
function offset([x, y, w, h]: Rect, base: Rect): Rect {
  return [base[0] + x, base[1] + y, w, h];
}
