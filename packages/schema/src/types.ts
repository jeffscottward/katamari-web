export type SchemaVersion = '1.0.0';

export type MissionGrade = 'S' | 'A' | 'B' | 'C' | 'TRY_AGAIN';

export type Vec3Tuple = [number, number, number];
/** x and z on the ground. */
export type Vec2Tuple = [number, number];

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
  /** Width, height and depth in metres. With it the ball meets the real box of the object instead of a sphere. */
  colliderExtents?: Vec3Tuple;
  pbrAsset?: string;
}

export interface ObjectSoundRefs {
  pickup: string;
  bump: string;
  drop?: string;
  sfxCategory?: SfxCategory;
}

export type PowerUpKind = 'magnet' | 'turbo' | 'size-surge';

export interface ObjectPowerUpDef {
  kind: PowerUpKind;
  durationSec: number;
  strength?: number;
}

export interface ObjectEasterEggDef {
  nod: string;
  hint?: string;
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
  powerUp?: ObjectPowerUpDef;
  easterEgg?: ObjectEasterEggDef;
  tags: string[];
  license: string;
  author: string;
}

/** `hill` and `pond` are ellipses inside their box: a round rise, and a round hollow below the floor. */
export type SurfaceKind = 'floor' | 'rug' | 'platform' | 'ramp' | 'wall' | 'decor' | 'launcher' | 'hill' | 'pond';

/** Patterns that the renderer draws on the ground and on scenery, without image files. */
export const GROUND_TEXTURES = [
  'plain',
  'asphalt',
  'paving',
  'brick',
  'grass',
  'dirt',
  'sand',
  'planks',
  'blocks',
  'tiles',
  'gravel',
] as const;
export type GroundTexture = (typeof GROUND_TEXTURES)[number];
export type RampDirection = '+x' | '-x' | '+z' | '-z';

export type MotionStyle = 'walk' | 'roll' | 'hop' | 'fly';

/** Closed path. Points are offsets in metres from the authored position. */
export interface MotionPathDef {
  points: Vec3Tuple[];
  speedMps: number;
  /** Start position along the path, 0 to 1. */
  phase?: number;
  /** How the model moves while it travels. */
  style?: MotionStyle;
}

export interface LevelSurfaceDef {
  id: string;
  kind: SurfaceKind;
  position: Vec3Tuple;
  size: Vec3Tuple;
  color: string;
  rampDirection?: RampDirection;
  climbable?: boolean;
  materialTag?: string;
  /** Upward speed in m/s that a launcher gives the ball. */
  launchSpeedMps?: number;
  /** A moving platform carries the ball that stands on it. */
  motion?: MotionPathDef;
  /** Only for collisions: scenery or ground shows this place. */
  hidden?: boolean;
  /** Scenery model (`pack:name`) that is drawn instead of a box, also while it moves. */
  model?: string;
  texture?: GroundTexture;
}

/** A named part of a stage. */
export interface LevelZoneDef {
  id: string;
  name: string;
  /** minX, minZ, maxX, maxZ */
  rect: [number, number, number, number];
  /** Ball size in cm at which the zone is meant to open. */
  fromCm?: number;
}

/** A model that never sticks to the ball. `pack:name` is the file `models/name.gltf` of that pack. */
export interface LevelSceneryDef {
  model: string;
  position: Vec3Tuple;
  rotationY?: number;
  scale?: number | Vec3Tuple;
}

/** A flat piece of painted ground. */
export interface LevelGroundDef {
  texture: GroundTexture;
  color: string;
  points: Vec2Tuple[];
  /** Height in metres of the surface it lies on. */
  y?: number;
  /** Pieces with a higher layer cover pieces with a lower one. */
  layer?: number;
  /** A kerb around the piece. */
  border?: { widthM: number; heightM: number; color: string };
}

/** A painted line, for example the edge of a road or a chalk drawing. */
export interface LevelLineDef {
  points: Vec2Tuple[];
  widthM: number;
  color: string;
  dashM?: number;
  closed?: boolean;
}

export interface LevelPlacementDef {
  instanceId?: string;
  objectId: string;
  position: Vec3Tuple;
  rotationY?: number;
  scaleMultiplier?: number;
  motion?: MotionPathDef;
  /** Name of the row, ring or scene that this object was placed with. */
  patternId?: string;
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

export interface LevelStoryDef {
  chapter: number;
  order: number;
  musicTrackId: string;
  briefing: string[];
  successLine: string;
  retryLine: string;
}

export interface KatamariLevelDef {
  schemaVersion: SchemaVersion;
  id: string;
  name: string;
  description: string;
  startDiameterCm: number;
  targetDiameterCm: number;
  timeLimitSec: number;
  /** Share of each object's volume that the ball keeps in this level, from 0.05 to 1. Without it the ball keeps all. */
  growth?: number;
  rngSeed?: number;
  playerSpawn: SpawnPointDef;
  multiplayerSpawns?: SpawnPointDef[];
  bounds: LevelBoundsDef;
  skyColor: string;
  lighting: LevelLightingDef;
  surfaces: LevelSurfaceDef[];
  placements: LevelPlacementDef[];
  zones?: LevelZoneDef[];
  /** The way through the stage, as points on the ground. */
  route?: Vec2Tuple[];
  scenery?: LevelSceneryDef[];
  ground?: LevelGroundDef[];
  lines?: LevelLineDef[];
  objectives?: LevelObjectiveDef[];
  story?: LevelStoryDef;
  /** Track to play when the level has no story block. */
  musicTrackId?: string;
  /** Package names of the packs whose objects this level uses. */
  packDependencies: string[];
  tags: string[];
  license: string;
  author: string;
}

export const CHARACTER_ACCESSORIES = [
  'none',
  'party-hat',
  'crown',
  'top-hat',
  'antenna',
  'flower',
  'headphones',
] as const;
export type CharacterAccessory = (typeof CHARACTER_ACCESSORIES)[number];
export type CharacterRegion = 'torso' | 'head' | 'arms' | 'legs';

export interface CharacterCustomization {
  colors?: Partial<Record<CharacterRegion, string>>;
  headScale?: number;
  bodyScale?: number;
  limbScale?: number;
  accessory?: CharacterAccessory;
  accessoryColor?: string;
}

export interface KatamariCharacterDef {
  schemaVersion: SchemaVersion;
  id: string;
  name: string;
  rigStyle: 'stiff' | 'articulated';
  /** Own movement while pushing; without it the character only strides. */
  walk?: 'swing' | 'hop' | 'lean' | 'twist';
  heightCm: number;
  model: {
    gltf: string;
    scale?: number;
  };
  accentColor?: string;
  bio?: string;
  customization?: CharacterCustomization;
  basedOn?: string;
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

export interface TextureMaterialDef {
  /** Color image path inside the pack. */
  map: string;
  normalMap?: string;
  /** Size in metres of one tile on level surfaces. */
  repeatM: number;
  roughness: number;
  metalness: number;
  /** 0 shows the image color, 1 multiplies it by the model's own color. */
  tint: number;
}

export interface KatamariTexturePackDef {
  schemaVersion: SchemaVersion;
  id: string;
  name: string;
  description?: string;
  materials: Record<string, TextureMaterialDef>;
  surfaces: Partial<Record<SurfaceKind, string>>;
  materialTags?: Record<string, string>;
  objects: Partial<Record<SfxCategory, string>>;
  sources?: Array<{ name: string; url: string; license: string }>;
  license: string;
  author: string;
}

export type SynthWave = 'sine' | 'triangle' | 'square' | 'sawtooth';

export interface KatamariMusicDef {
  schemaVersion: SchemaVersion;
  id: string;
  title: string;
  artist: string;
  bpm: number;
  stepDiv: number;
  leadWave: SynthWave;
  bassWave: SynthWave;
  lead: number[];
  bass: number[];
  chords: number[][];
  license: string;
  author: string;
}

export type PackType =
  | 'objects'
  | 'levels'
  | 'characters'
  | 'ball-skins'
  | 'texture-packs'
  | 'music'
  | 'mixed';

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
    texturePacks?: string[];
    music?: string[];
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
