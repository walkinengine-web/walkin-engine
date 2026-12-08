import { Injectable, Logger } from '@nestjs/common';
import {
  SkillDefinition,
  SKILL_LIBRARY,
  skillSlugForAgentCode,
  VALID_AGENT_SKILL_SLUGS,
} from './skill-library';

export interface SkillLoadResult {
  /** Skill definitions that resolved (instructions will be injected into the prompt). */
  loaded: SkillDefinition[];
  /** Slugs the agent asked for that are not in the library (invalid/unknown). */
  missing: string[];
  /** The block of text to inject into the agent's system prompt. Empty when nothing loaded. */
  promptBlock: string;
}

/**
 * Pure resolution: map a set of skill slugs to loadable definitions + an
 * injection block. No I/O — unit-testable and cannot fabricate: a slug that is
 * not in the library is reported in `missing`, never silently substituted.
 * (The executor calls this directly; the class below is the DI wrapper.)
 */
export function resolveSkillSlugs(slugs: string[] | null | undefined): { loaded: SkillDefinition[]; missing: string[] } {
  const wanted = (slugs || []).map((s) => String(s || '').trim()).filter(Boolean);
  const loaded: SkillDefinition[] = [];
  const missing: string[] = [];
  const seen = new Set<string>();
  for (const raw of wanted) {
    const slug = raw.toLowerCase();
    if (seen.has(slug)) continue;
    seen.add(slug);
    const def = SKILL_LIBRARY[slug];
    if (def) loaded.push(def);
    else missing.push(raw);
  }
  return { loaded, missing };
}

export function buildSkillPromptBlock(loaded: SkillDefinition[]): string {
  if (loaded.length === 0) return '';
  const lines: string[] = ['YOUR SKILLS (work by these methods; they are loaded now, not assumed):'];
  for (const s of loaded) {
    lines.push(`\n## ${s.name}`);
    lines.push(`Goal: ${s.summary}`);
    for (const step of s.instructions) lines.push(`- ${step}`);
    lines.push(`Output contract: ${s.outputContract}`);
  }
  lines.push(
    '\nWhen a skill cannot produce a real result (missing data, unavailable tool, no connected source), say so explicitly and state the limitation — do not fill the gap with invented content.',
  );
  return lines.join('\n');
}

/** Build the full load result for a slug list. */
export function loadSkills(slugs: string[] | null | undefined): SkillLoadResult {
  const { loaded, missing } = resolveSkillSlugs(slugs);
  return { loaded, missing, promptBlock: buildSkillPromptBlock(loaded) };
}

/**
 * P1.6 — DI wrapper over the pure functions, for services/controllers that want
 * to inject it. The pure functions above are what the executor actually uses.
 */
@Injectable()
export class SkillLoaderService {
  private readonly logger = new Logger(SkillLoaderService.name);

  resolve(slugs: string[] | null | undefined): SkillLoadResult {
    const r = loadSkills(slugs);
    if (r.missing.length) {
      this.logger.warn(`Skills not found in library (reported, not substituted): ${r.missing.join(', ')}`);
    }
    return r;
  }

  defaultForAgentCode(code: string): SkillDefinition | null {
    return SKILL_LIBRARY[skillSlugForAgentCode(code)] ?? null;
  }

  isValid(slug: string): boolean {
    return VALID_AGENT_SKILL_SLUGS.includes(slug.toLowerCase());
  }

  validateForAgent(_code: string, requested: string[] | null | undefined): { valid: string[]; invalid: string[] } {
    const valid: string[] = [];
    const invalid: string[] = [];
    for (const s of requested || []) {
      const t = String(s || '').trim();
      if (!t) continue;
      (this.isValid(t) ? valid : invalid).push(t);
    }
    return { valid, invalid };
  }
}
