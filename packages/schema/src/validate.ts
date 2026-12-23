import * as generated from './generated/validators.js';
import objectSchema from '../schemas/v1/object.schema.json' with { type: 'json' };
import levelSchema from '../schemas/v1/level.schema.json' with { type: 'json' };
import characterSchema from '../schemas/v1/character.schema.json' with { type: 'json' };
import ballSkinSchema from '../schemas/v1/ball-skin.schema.json' with { type: 'json' };
import texturePackSchema from '../schemas/v1/texture-pack.schema.json' with { type: 'json' };
import musicSchema from '../schemas/v1/music.schema.json' with { type: 'json' };
import packSchema from '../schemas/v1/pack.schema.json' with { type: 'json' };
import type {
  KatamariBallSkinDef,
  KatamariCharacterDef,
  KatamariLevelDef,
  KatamariMusicDef,
  KatamariObjectDef,
  KatamariPackManifest,
  KatamariTexturePackDef,
  ValidationIssue,
  ValidationResult,
} from './types.js';

/** The shape Ajv gives a compiled validator. Generated code carries no types. */
interface GeneratedValidator {
  (input: unknown): boolean;
  errors?: Array<{ instancePath?: string; message?: string }> | null;
}

const compiled = generated as unknown as Record<
  | 'validateObject'
  | 'validateLevel'
  | 'validateCharacter'
  | 'validateBallSkin'
  | 'validateTexturePack'
  | 'validateMusic'
  | 'validatePack',
  GeneratedValidator
>;

function formatErrors(errors: GeneratedValidator['errors']): ValidationIssue[] {
  if (!errors || errors.length === 0) return [];
  return errors.map((err) => ({
    path: err.instancePath || '/',
    message: err.message ?? 'Schema validation error',
  }));
}

function runValidator<T>(
  fn: GeneratedValidator,
  input: unknown,
  extraCheck?: (data: T) => ValidationIssue[],
): ValidationResult<T> {
  const valid = fn(input);
  if (!valid) {
    return { valid: false, errors: formatErrors(fn.errors) };
  }
  const data = input as T;
  const extra = extraCheck ? extraCheck(data) : [];
  if (extra.length > 0) {
    return { valid: false, errors: extra };
  }
  return { valid: true, data, errors: [] };
}

export function validateObject(input: unknown): ValidationResult<KatamariObjectDef> {
  return runValidator(compiled.validateObject, input, (obj) => {
    const issues: ValidationIssue[] = [];
    if (obj.easterEgg && !obj.tags.includes('easter-egg')) {
      issues.push({
        path: '/tags',
        message: 'objects declaring easterEgg metadata must include the "easter-egg" tag',
      });
    }
    return issues;
  });
}

export function validateLevel(input: unknown): ValidationResult<KatamariLevelDef> {
  return runValidator(compiled.validateLevel, input, (level) => {
    const issues: ValidationIssue[] = [];
    if (level.targetDiameterCm <= level.startDiameterCm) {
      issues.push({
        path: '/targetDiameterCm',
        message: 'targetDiameterCm must be greater than startDiameterCm',
      });
    }
    if (level.bounds.maxX <= level.bounds.minX) {
      issues.push({ path: '/bounds', message: 'bounds.maxX must be greater than bounds.minX' });
    }
    if (level.bounds.maxZ <= level.bounds.minZ) {
      issues.push({ path: '/bounds', message: 'bounds.maxZ must be greater than bounds.minZ' });
    }
    for (let i = 0; i < level.surfaces.length; i++) {
      const surface = level.surfaces[i];
      if (surface && surface.kind === 'ramp' && !surface.rampDirection) {
        issues.push({
          path: `/surfaces/${i}/rampDirection`,
          message: 'ramp surface must specify rampDirection (+x, -x, +z, or -z)',
        });
      }
    }
    return issues;
  });
}

export function validateCharacter(input: unknown): ValidationResult<KatamariCharacterDef> {
  return runValidator(compiled.validateCharacter, input);
}

export function validateBallSkin(input: unknown): ValidationResult<KatamariBallSkinDef> {
  return runValidator(compiled.validateBallSkin, input);
}

/** Every material a texture pack refers to must be one it defines. */
export function validateTexturePack(input: unknown): ValidationResult<KatamariTexturePackDef> {
  return runValidator(compiled.validateTexturePack, input, (tex) => {
    const issues: ValidationIssue[] = [];
    const groups = { surfaces: tex.surfaces, materialTags: tex.materialTags ?? {}, objects: tex.objects };
    for (const [group, map] of Object.entries(groups)) {
      for (const [key, material] of Object.entries(map)) {
        if (material !== undefined && !Object.hasOwn(tex.materials, material)) {
          issues.push({ path: `/${group}/${key}`, message: `material "${material}" is not defined` });
        }
      }
    }
    return issues;
  });
}

export function validateMusic(input: unknown): ValidationResult<KatamariMusicDef> {
  return runValidator(compiled.validateMusic, input);
}

export function validatePack(input: unknown): ValidationResult<KatamariPackManifest> {
  return runValidator(compiled.validatePack, input);
}

export const SCHEMAS_V1 = {
  object: objectSchema,
  level: levelSchema,
  character: characterSchema,
  ballSkin: ballSkinSchema,
  texturePack: texturePackSchema,
  music: musicSchema,
  pack: packSchema,
} as const;
