/**
 * Horizontal minimap pixels per half tile (one unit of x - y) - pure, unit-tested. 3.75 => a tile is 7.5 x 3.75 px and
 * the frame shows roughly 13 tiles across - 150 % of the earlier 2.5 (5 x 2.5 px, ~19 tiles): the streets, buildings
 * and monsters right around the player are easier to read. The frame keeps its size; the map is baked at this scale
 * (never stretched), so positions stay exact. Independent of the game camera's zoom.
 */
export const MINIMAP_BASE_ZOOM = 2.5;
export const MINIMAP_ZOOM = MINIMAP_BASE_ZOOM * 1.5;
