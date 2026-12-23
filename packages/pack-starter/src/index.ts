import type { KatamariBallSkinDef, KatamariCharacterDef, KatamariObjectDef, KatamariPackManifest } from '@jeffscottward/katamari-schema';
import packManifestJson from '../pack.json' with { type: 'json' };
import cosmicRollerCharJson from '../characters/cosmic-roller.json' with { type: 'json' };
import classicCoreSkinJson from '../ball-skins/classic-core.json' with { type: 'json' };
import smoothOrbSkinJson from '../ball-skins/smooth-orb.json' with { type: 'json' };
import diceCubeSkinJson from '../ball-skins/dice-cube.json' with { type: 'json' };
import novaStarSkinJson from '../ball-skins/nova-star.json' with { type: 'json' };
import nightCoreSkinJson from '../ball-skins/night-core.json' with { type: 'json' };
import gltfAssetsJson from './gltf-assets.json' with { type: 'json' };
import thumbtackObj from '../objects/thumbtack.json' with { type: 'json' };
import paperclipObj from '../objects/paperclip.json' with { type: 'json' };
import diceObj from '../objects/dice.json' with { type: 'json' };
import coinObj from '../objects/coin.json' with { type: 'json' };
import buttonObj from '../objects/button.json' with { type: 'json' };
import marbleObj from '../objects/marble.json' with { type: 'json' };
import candyObj from '../objects/candy.json' with { type: 'json' };
import eraserObj from '../objects/eraser.json' with { type: 'json' };
import legoBrickObj from '../objects/lego-brick.json' with { type: 'json' };
import batteryObj from '../objects/battery.json' with { type: 'json' };
import appleObj from '../objects/apple.json' with { type: 'json' };
import donutObj from '../objects/donut.json' with { type: 'json' };
import teacupObj from '../objects/teacup.json' with { type: 'json' };
import rubberDuckObj from '../objects/rubber-duck.json' with { type: 'json' };
import sodaCanObj from '../objects/soda-can.json' with { type: 'json' };
import pencilObj from '../objects/pencil.json' with { type: 'json' };
import alarmClockObj from '../objects/alarm-clock.json' with { type: 'json' };
import bookObj from '../objects/book.json' with { type: 'json' };
import teapotObj from '../objects/teapot.json' with { type: 'json' };
import soccerBallObj from '../objects/soccer-ball.json' with { type: 'json' };
import shoeObj from '../objects/shoe.json' with { type: 'json' };
import toasterObj from '../objects/toaster.json' with { type: 'json' };
import pottedPlantObj from '../objects/potted-plant.json' with { type: 'json' };
import trafficConeObj from '../objects/traffic-cone.json' with { type: 'json' };
import lampObj from '../objects/lamp.json' with { type: 'json' };
import stoolObj from '../objects/stool.json' with { type: 'json' };
import tvRetroObj from '../objects/tv-retro.json' with { type: 'json' };
import chairObj from '../objects/chair.json' with { type: 'json' };
import lowTableObj from '../objects/low-table.json' with { type: 'json' };
import bookshelfObj from '../objects/bookshelf.json' with { type: 'json' };

export const STARTER_PACK_MANIFEST = packManifestJson as KatamariPackManifest;

export const STARTER_OBJECTS: readonly KatamariObjectDef[] = [
  thumbtackObj as KatamariObjectDef,
  paperclipObj as KatamariObjectDef,
  diceObj as KatamariObjectDef,
  coinObj as KatamariObjectDef,
  buttonObj as KatamariObjectDef,
  marbleObj as KatamariObjectDef,
  candyObj as KatamariObjectDef,
  eraserObj as KatamariObjectDef,
  legoBrickObj as KatamariObjectDef,
  batteryObj as KatamariObjectDef,
  appleObj as KatamariObjectDef,
  donutObj as KatamariObjectDef,
  teacupObj as KatamariObjectDef,
  rubberDuckObj as KatamariObjectDef,
  sodaCanObj as KatamariObjectDef,
  pencilObj as KatamariObjectDef,
  alarmClockObj as KatamariObjectDef,
  bookObj as KatamariObjectDef,
  teapotObj as KatamariObjectDef,
  soccerBallObj as KatamariObjectDef,
  shoeObj as KatamariObjectDef,
  toasterObj as KatamariObjectDef,
  pottedPlantObj as KatamariObjectDef,
  trafficConeObj as KatamariObjectDef,
  lampObj as KatamariObjectDef,
  stoolObj as KatamariObjectDef,
  tvRetroObj as KatamariObjectDef,
  chairObj as KatamariObjectDef,
  lowTableObj as KatamariObjectDef,
  bookshelfObj as KatamariObjectDef,
];

export const STARTER_CHARACTERS: readonly KatamariCharacterDef[] = [
  cosmicRollerCharJson as KatamariCharacterDef,
];

export const STARTER_BALL_SKINS: readonly KatamariBallSkinDef[] = [
  classicCoreSkinJson as KatamariBallSkinDef,
  smoothOrbSkinJson as KatamariBallSkinDef,
  diceCubeSkinJson as KatamariBallSkinDef,
  novaStarSkinJson as KatamariBallSkinDef,
  nightCoreSkinJson as KatamariBallSkinDef,
];

export const STARTER_GLTF_ASSETS: Record<string, Record<string, unknown>> = gltfAssetsJson as unknown as Record<string, Record<string, unknown>>;

export interface StarterPackBundle {
  manifest: KatamariPackManifest;
  objects: readonly KatamariObjectDef[];
  characters: readonly KatamariCharacterDef[];
  ballSkins: readonly KatamariBallSkinDef[];
  gltfAssets: Record<string, Record<string, unknown>>;
}

export const STARTER_PACK: StarterPackBundle = {
  manifest: STARTER_PACK_MANIFEST,
  objects: STARTER_OBJECTS,
  characters: STARTER_CHARACTERS,
  ballSkins: STARTER_BALL_SKINS,
  gltfAssets: STARTER_GLTF_ASSETS,
};
