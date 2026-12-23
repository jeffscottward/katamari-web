import type { KatamariCharacterDef, KatamariLevelDef, KatamariObjectDef, KatamariPackManifest } from '@jeffscottward/katamari-schema';
import packManifestJson from '../pack.json' with { type: 'json' };
import prismScoutChar from '../characters/prism-scout.json' with { type: 'json' };
import orbitSproutChar from '../characters/orbit-sprout.json' with { type: 'json' };
import nebulaKnightChar from '../characters/nebula-knight.json' with { type: 'json' };
import powerMagnetObj from '../objects/power-magnet.json' with { type: 'json' };
import powerTurboObj from '../objects/power-turbo.json' with { type: 'json' };
import powerBloomObj from '../objects/power-bloom.json' with { type: 'json' };
import eggMysteryBlockObj from '../objects/secret-moth-lamp.json' with { type: 'json' };
import eggPrismGemObj from '../objects/secret-singing-pear.json' with { type: 'json' };
import eggHeartCubeObj from '../objects/secret-pocket-whale.json' with { type: 'json' };
import eggBlockBladeObj from '../objects/secret-left-glove.json' with { type: 'json' };
import eggTriShardObj from '../objects/secret-clockwork-egg.json' with { type: 'json' };
import cloverTuftObj from '../objects/clover-tuft.json' with { type: 'json' };
import redMushroomObj from '../objects/red-mushroom.json' with { type: 'json' };
import bentoBoxObj from '../objects/bento-box.json' with { type: 'json' };
import gardenGnomeObj from '../objects/garden-gnome.json' with { type: 'json' };
import paperLanternObj from '../objects/paper-lantern.json' with { type: 'json' };
import wateringCanObj from '../objects/watering-can.json' with { type: 'json' };
import stoneLanternObj from '../objects/stone-lantern.json' with { type: 'json' };
import arcadeCabinetObj from '../objects/arcade-cabinet.json' with { type: 'json' };
import parkBenchObj from '../objects/park-bench.json' with { type: 'json' };
import marketCartObj from '../objects/market-cart.json' with { type: 'json' };
import sunbeam_study_levelJson from '../levels/sunbeam-study.json' with { type: 'json' };
import clover_courtyard_levelJson from '../levels/clover-courtyard.json' with { type: 'json' };
import starlight_market_levelJson from '../levels/starlight-market.json' with { type: 'json' };

export const STORY_PACK_MANIFEST = packManifestJson as KatamariPackManifest;

export const STORY_CHARACTERS: readonly KatamariCharacterDef[] = [
  prismScoutChar as KatamariCharacterDef,
  orbitSproutChar as KatamariCharacterDef,
  nebulaKnightChar as KatamariCharacterDef,
];

export const STORY_OBJECTS: readonly KatamariObjectDef[] = [
  powerMagnetObj as KatamariObjectDef,
  powerTurboObj as KatamariObjectDef,
  powerBloomObj as KatamariObjectDef,
  eggMysteryBlockObj as KatamariObjectDef,
  eggPrismGemObj as KatamariObjectDef,
  eggHeartCubeObj as KatamariObjectDef,
  eggBlockBladeObj as KatamariObjectDef,
  eggTriShardObj as KatamariObjectDef,
  cloverTuftObj as KatamariObjectDef,
  redMushroomObj as KatamariObjectDef,
  bentoBoxObj as KatamariObjectDef,
  gardenGnomeObj as KatamariObjectDef,
  paperLanternObj as KatamariObjectDef,
  wateringCanObj as KatamariObjectDef,
  stoneLanternObj as KatamariObjectDef,
  arcadeCabinetObj as KatamariObjectDef,
  parkBenchObj as KatamariObjectDef,
  marketCartObj as KatamariObjectDef,
];

export const SUNBEAM_STUDY_LEVEL = sunbeam_study_levelJson as KatamariLevelDef;
export const CLOVER_COURTYARD_LEVEL = clover_courtyard_levelJson as KatamariLevelDef;
export const STARLIGHT_MARKET_LEVEL = starlight_market_levelJson as KatamariLevelDef;

export const STORY_LEVELS: readonly KatamariLevelDef[] = [
  SUNBEAM_STUDY_LEVEL,
  CLOVER_COURTYARD_LEVEL,
  STARLIGHT_MARKET_LEVEL,
];
