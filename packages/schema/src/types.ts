export type SchemaVersion = '1.0.0';

export type Vec3Tuple = [number, number, number];

export type ColliderKind = 'sphere' | 'box' | 'capsule';

export type SfxCategory =
  | 'metal'
  | 'wood'
  | 'plastic'
  | 'ceramic'
  | 'soft'
  | 'organic'
  | 'glass'
  | 'electronic';

export interface ObjectModelRef {
  gltf: string;
  scale?: number;
  offset?: Vec3Tuple;
  collider?: ColliderKind;
  colliderExtents?: Vec3Tuple;
  pbrAsset?: string;
}

export interface ObjectSoundRefs {
  pickup: string;
  bump: string;
  drop?: string;
  sfxCategory?: SfxCategory;
}

export interface KatamariObjectDef {
  schemaVersion: SchemaVersion;
  id: string;
  name: string;
  category: string;
  sizeCm: number;
  weightGrams: number;
  points: number;
  pickupRatioOverride?: number;
  volumeFactor?: number;
  model: ObjectModelRef;
  sounds: ObjectSoundRefs;
  tags: string[];
  license: string;
  author: string;
}

export type SurfaceKind = 'floor' | 'rug' | 'platform' | 'ramp' | 'wall' | 'decor';
export type RampDirection = '+x' | '-x' | '+z' | '-z';

export interface LevelSurfaceDef {
  id: string;
  kind: SurfaceKind;
  position: Vec3Tuple;
  size: Vec3Tuple;
  color: string;
  rampDirection?: RampDirection;
  climbable?: boolean;
  materialTag?: string;
}

export interface LevelPlacementDef {
  instanceId?: string;
  objectId: string;
  position: Vec3Tuple;
  rotationY?: number;
  scaleMultiplier?: number;
}

export interface LevelObjectiveDef {
  kind: 'diameterCm' | 'count' | 'points' | 'tagCount';
  targetValue: number;
  tag?: string;
  label: string;
}

export interface SpawnPointDef {
  position: Vec3Tuple;
  yaw: number;
}

export interface LevelLightingDef {
  ambientColor: string;
  ambientIntensity: number;
  sunColor: string;
  sunIntensity: number;
  sunPosition: Vec3Tuple;
}

export interface LevelBoundsDef {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  wallHeight: number;
}

export interface KatamariLevelDef {
  schemaVersion: SchemaVersion;
  id: string;
  name: string;
  description: string;
  startDiameterCm: number;
  targetDiameterCm: number;
  timeLimitSec: number;
  rngSeed?: number;
  playerSpawn: SpawnPointDef;
  multiplayerSpawns?: SpawnPointDef[];
  bounds: LevelBoundsDef;
  skyColor: string;
  lighting: LevelLightingDef;
  surfaces: LevelSurfaceDef[];
  placements: LevelPlacementDef[];
  objectives?: LevelObjectiveDef[];
  packDependencies: string[];
  tags: string[];
  license: string;
  author: string;
}

export interface KatamariCharacterDef {
  schemaVersion: SchemaVersion;
  id: string;
  name: string;
  rigStyle: 'stiff' | 'articulated';
  heightCm: number;
  model: {
    gltf: string;
    scale?: number;
  };
  accentColor?: string;
  license: string;
  author: string;
}

export interface KatamariBallSkinDef {
  schemaVersion: SchemaVersion;
  id: string;
  name: string;
  shape: 'sphere' | 'cube' | 'dodecahedron' | 'star' | 'custom';
  primaryColor: string;
  accentColor: string;
  model?: {
    gltf: string;
  };
  license: string;
  author: string;
}

export type PackType = 'objects' | 'levels' | 'characters' | 'ball-skins' | 'mixed';

export interface KatamariPackManifest {
  schemaVersion: SchemaVersion;
  id: string;
  name: string;
  version: string;
  packType: PackType;
  description?: string;
  entries: {
    objects?: string[];
    levels?: string[];
    characters?: string[];
    ballSkins?: string[];
  };
  license: string;
  author: string;
  creditsFile: string;
}

export interface ValidationIssue {
  path: string;
  message: string;
}

export interface ValidationResult<T> {
  valid: boolean;
  data?: T;
  errors: ValidationIssue[];
}
