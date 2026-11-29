/**
 * Whether this run of the game has its gameplay interface: the UI scene (status panel, hotbar, minimap, menu buttons,
 * every window - Status, Inventory / Equipment, Skills, Passive Tree, Auto Play, Settings -, the quest tracker, the
 * tutorials, dialogue, their keyboard shortcuts), the name plate under the player, the tutorial quests and Esc.
 *
 * The game itself never switches it off. A tool page that only needs the world drawn and walkable (the standalone
 * Map Object Editor, a developer page that is not part of the game build) calls `disableGameplayUi()` before the game
 * boots; the game scene then never starts the UI scene and never registers those inputs - nothing is created and then
 * hidden.
 */
let enabled = true;

export function isGameplayUiEnabled(): boolean {
  return enabled;
}

/** For tool pages only, before the game boots. There is no way back within a page: reload it. */
export function disableGameplayUi(): void {
  enabled = false;
}
