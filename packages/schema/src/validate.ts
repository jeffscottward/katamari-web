import Ajv2020 from 'ajv/dist/2020.js';
import type { ErrorObject, ValidateFunction } from 'ajv';
import objectSchema from '../schemas/v1/object.schema.json' with { type: 'json' };
import levelSchema from '../schemas/v1/level.schema.json' with { type: 'json' };
import characterSchema from '../schemas/v1/character.schema.json' with { type: 'json' };
import ballSkinSchema from '../schemas/v1/ball-skin.schema.json' with { type: 'json' };
import packSchema from '../schemas/v1/pack.schema.json' with { type: 'json' };
import type {
  KatamariBallSkinDef,
  KatamariCharacterDef,
  KatamariLevelDef,
  KatamariObjectDef,
  KatamariPackManifest,
  ValidationIssue,
  ValidationResult,
} from './types.js';

const ajv = new Ajv2020({
  allErrors: true,
  strict: false,
});

const validateObjectFn = ajv.compile<KatamariObjectDef>(objectSchema);
const validateLevelFn = ajv.compile<KatamariLevelDef>(levelSchema);
const validateCharacterFn = ajv.compile<KatamariCharacterDef>(characterSchema);
const validateBallSkinFn = ajv.compile<KatamariBallSkinDef>(ballSkinSchema);
const validatePackFn = ajv.compile<KatamariPackManifest>(packSchema);

function formatErrors(errors: ErrorObject[] | null | undefined): ValidationIssue[] {
  if (!errors || errors.length === 0) return [];
  return errors.map((err) => ({
    path: err.instancePath || '/',
    message: err.message ?? 'Schema validation error',
  }));
}

function runValidator<T>(
  fn: ValidateFunction<T>,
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
  return runValidator(validateObjectFn, input, (obj) => {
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
  return runValidator(validateLevelFn, input, (level) => {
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
  return runValidator(validateCharacterFn, input);
}

export function validateBallSkin(input: unknown): ValidationResult<KatamariBallSkinDef> {
  return runValidator(validateBallSkinFn, input);
}

export function validatePack(input: unknown): ValidationResult<KatamariPackManifest> {
  return runValidator(validatePackFn, input);
}

export const SCHEMAS_V1 = {
  object: objectSchema,
  level: levelSchema,
  character: characterSchema,
  ballSkin: ballSkinSchema,
  pack: packSchema,
} as const;
