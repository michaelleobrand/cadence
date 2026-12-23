// The prerequisite graph, as questions the engine can ask of it. The graph itself is
// content (content/curriculum.ts) and is checked for cycles there.
import { SKILLS, SKILL_BY_ID } from '../content/curriculum';
import { isTrackId } from '../content/ids';
import type { TrackId } from '../content/types';

export type SkillCode = string;

export const skillTitle = (id: SkillCode): string => SKILL_BY_ID[id]?.title ?? id;
export const directPrerequisites = (id: SkillCode): SkillCode[] => SKILL_BY_ID[id]?.prerequisites ?? [];

/** Every skill behind this one, with how many steps back it is by the shortest route. */
export function ancestors(id: SkillCode): Map<SkillCode, number> {
  const out = new Map<SkillCode, number>();
  let layer = directPrerequisites(id);
  for (let depth = 1; layer.length; depth++) {
    const next: SkillCode[] = [];
    for (const p of layer) if (!out.has(p)) { out.set(p, depth); next.push(...directPrerequisites(p)); }
    layer = next;
  }
  return out;
}

/** Every skill that needs this one, directly or not. */
export function dependents(id: SkillCode): Set<SkillCode> {
  return new Set(SKILLS.filter((s) => ancestors(s.id).has(id)).map((s) => s.id));
}

/** Prerequisites first. Skills with no order between them keep the order given. */
export function inTeachingOrder<T extends SkillCode>(ids: readonly T[]): T[] {
  const left = [...ids];
  const out: T[] = [];
  while (left.length) {
    const i = left.findIndex((id) => { const a = ancestors(id); return !left.some((other) => a.has(other)); });
    out.push(...left.splice(i, 1));
  }
  return out;
}

/** The playable lesson that teaches this skill, if there is one. */
export const lessonFor = (id: SkillCode): TrackId | null => (isTrackId(id) ? id : null);
