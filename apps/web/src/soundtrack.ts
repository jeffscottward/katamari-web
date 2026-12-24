import type { RecordedTrack } from '@jeffscottward/katamari-engine';
import zazie from './music/zazie.mp3?url';
import quirkyDog from './music/quirky-dog.mp3?url';
import beachfrontCelebration from './music/beachfront-celebration.mp3?url';
import dailyBeetle from './music/daily-beetle.mp3?url';
import jauntyGumption from './music/jaunty-gumption.mp3?url';
import bossabossa from './music/bossabossa.mp3?url';
import modernJazzSamba from './music/modern-jazz-samba.mp3?url';
import onionCapers from './music/onion-capers.mp3?url';

/** Every track is by one artist, under one licence. Sources, licence and changes: `music/CREDITS.md`. */
const byKevinMacLeod = (id: string, title: string, url: string, isrc: string): RecordedTrack => ({
  id,
  title,
  artist: 'Kevin MacLeod (incompetech.com)',
  url,
  license: 'CC BY 4.0',
  licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
  sourceUrl: `https://incompetech.com/music/royalty-free/index.html?isrc=${isrc}`,
});

/** The first track plays on the title screen. A level names its track in `musicTrackId`. */
export const SOUNDTRACK: readonly RecordedTrack[] = [
  byKevinMacLeod('zazie', 'Zazie', zazie, 'USUAN1700062'),
  byKevinMacLeod('quirky-dog', 'Quirky Dog', quirkyDog, 'USUAN1500053'),
  byKevinMacLeod('beachfront-celebration', 'Beachfront Celebration', beachfrontCelebration, 'USUAN1200022'),
  byKevinMacLeod('daily-beetle', 'Daily Beetle', dailyBeetle, 'USUAN1500025'),
  byKevinMacLeod('jaunty-gumption', 'Jaunty Gumption', jauntyGumption, 'USUAN1300017'),
  byKevinMacLeod('bossabossa', 'BossaBossa', bossabossa, 'USUAN1600055'),
  byKevinMacLeod('modern-jazz-samba', 'Modern Jazz Samba', modernJazzSamba, 'USUAN1100153'),
  byKevinMacLeod('onion-capers', 'Onion Capers', onionCapers, 'USUAN1800023'),
];
