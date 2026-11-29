import { disableGameplayUi } from '../../core/GameplayUi';

/**
 * Imported by the standalone editor page BEFORE the game's entry (world/editor/standalone): the game then boots without
 * its gameplay interface - the game scene never starts the UI scene (status panel, hotbar, minimap, menu buttons,
 * Status / Inventory / Equipment / Skills / Passive Tree windows, quest tracker, tutorials, their shortcuts), builds
 * no name plate and begins no quest. Nothing is created and hidden; it does not exist on this page.
 *
 * A module of its own because ES imports run in order: this must have run when `main` creates the game.
 */
disableGameplayUi();
