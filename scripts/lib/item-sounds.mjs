/**
 * Which sound an item of our own packs makes when the ball picks it up. The sounds are in
 * `packages/engine/src/audio/item-sounds.ts`. An item that is not listed sounds like its material.
 */
const ITEMS = {
  cat: 'cat black-cat skate-cat',
  dog: 'dog puppy dog-walker',
  cow: 'cow',
  sheep: 'sheep',
  pig: 'pig',
  horse: 'pony carousel-horse carousel-horse-gold carousel-horse-plum',
  duck: 'duck duckling',
  goose: 'goose goose-parade swan-boat',
  hen: 'hen',
  bird: 'pigeon chick flamingo',
  mouse: 'mouse',
  frog: 'frog',
  bug: 'ladybird butterfly beehive snail',
  person: 'cyclist kite-runner pie-waiter stilt-walker unicycle-juggler scarecrow bed-monster',

  horn: 'blue-car small-car delivery-van dump-truck tractor bumper-car toy-car',
  siren: 'fire-engine',
  whistle: 'toy-train toy-wagon',
  'bike-bell': 'bicycle bicycle-teal scooter',
  whoosh: 'paper-plane toy-plane toy-rocket toy-helicopter',

  food:
    'apple banana cabbage carrot corn-cob lemon melon melon-slice orange plum potato pumpkin strawberry tomato turnip mushroom ' +
    'biscuit bread bun cheese cupcake doughnut donut egg fish ice-lolly popcorn sandwich toffee-apple wrapped-sweet candy ' +
    'candy-floss candy-apple cotton-candy peanut-bag popcorn-kernel bento-box lunch-crate picnic-basket',
  plant:
    'acorn cone-tree round-tree town-tree planter flowerpot potted-plant tulip-gold tulip-pink tulip-red rose-red rose-white daisy ' +
    'hay-bale hay-roll red-mushroom clover-tuft',

  toy:
    'rubber-duck spring-duck dino-green dino-long bunny-plush teddy teddy-grey prize-bear doll-house peg-doll peg-doll-teal ' +
    'rocking-horse stacking-rings spinning-top pinwheel balloon balloon-gold balloon-red balloon-teal toy-key',
  ball: 'football soccer-ball beach-ball beanbag yarn boot trainer tyre life-ring',
  drum: 'toy-drum barrel oil-drum tin-can bin paint-tin',
  chime: 'xylophone snow-globe night-light town-lamp street-lamp lantern paper-lantern trophy strongman-bell gold-star',
  strum: 'guitar',
  phone: 'alarm-clock toy-phone phone-box',

  paper:
    'atlas book book-stack comic story-book school-book fairy-book jigsaw-piece mail-sack paper-boat playing-card ticket ' +
    'storage-box sticky-tape',
  stone: 'gnome garden-gnome stone-lantern sundial urn chalk',
  magic: 'power-bloom power-magnet power-turbo egg-tri-shard egg-block-blade egg-mystery-block egg-heart-cube egg-prism-gem',
};
const BY_ITEM = new Map(Object.entries(ITEMS).flatMap(([sound, ids]) => ids.split(' ').map((id) => [id, sound])));

/** `sounds.pickup` of an object. `id` is without the name of the pack. */
export function pickupSound(id, category, material) {
  return `pickup_${BY_ITEM.get(id) ?? (category === 'person' ? 'person' : material)}`;
}

export const listedItems = [...BY_ITEM.keys()];
