import { SKILL_DEFINITIONS } from '../../../src/skills/SkillDefinitions';
import { targetingType } from '../../../src/skills/SkillTargeting';
export function skillTargetingTypes(): Record<string, string> {
  return Object.fromEntries(Object.values(SKILL_DEFINITIONS).map((d) => [d.id, targetingType(d.targeting)]));
}
