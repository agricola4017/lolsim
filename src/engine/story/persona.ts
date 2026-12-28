import { Player, PlayerArchetype, RatingKey } from '../../types';
import { RATING_KEYS } from '../ratings';
import { pick } from './text';

/**
 * A finer reading of an archetype: what this particular lane bully or prodigy is like, from the rating
 * that stands out most and the one that lags furthest. It changes as the player does.
 */

const TITLE: Record<RatingKey, string[]> = {
  adaptability: ['Shapeshifter', 'Chameleon', 'Patch Surfer'],
  fortitude: ['Iron Nerve', 'Rock', 'Big-Game Heart'],
  consistency: ['Metronome', 'Sure Thing', 'Clockwork'],
  teamPlayer: ['Team First', 'Glue Player', 'Selfless Type'],
  leadership: ['Captain', 'Voice', 'Rallying Cry'],
  awareness: ['Map Reader', 'Radar', 'Early Warning'],
  laning: ['Lane Specialist', 'Wave Master', 'Trading Expert'],
  teamFighting: ['Brawler', 'Fight Night Regular', 'Chaos Merchant'],
  riskTaking: ['Gambler', 'Daredevil', 'Coin Flipper'],
  positioning: ['Tightrope Walker', 'Spacing Artist', 'Untouchable Type'],
  skillShots: ['Sharpshooter', 'Marksman', 'Hook Artist'],
  lastHitting: ['Farmer', 'Perfectionist', 'Minion Counter'],
  summonerSpells: ['Flash Artist', 'Cooldown Counter', 'Trickster'],
  stamina: ['Marathoner', 'Workhorse', 'Iron Lungs'],
  injuryResistance: ['Ironclad', 'Ever-Present', 'Never Sick'],
};

const PLUS: Record<RatingKey, string> = {
  adaptability: 'picks up any patch in a week',
  fortitude: 'gets calmer as the stakes rise',
  consistency: 'plays the same good game every night',
  teamPlayer: 'gives up gold without a word',
  leadership: 'is the voice the others follow',
  awareness: 'sees the gank before it starts',
  laning: 'squeezes every lane for all it has',
  teamFighting: 'comes alive when ten players collide',
  riskTaking: 'takes the fight nobody else would',
  positioning: 'is never where the damage lands',
  skillShots: 'does not miss when it matters',
  lastHitting: 'barely drops a minion',
  summonerSpells: 'wins the summoner spell war',
  stamina: 'is still sharp in minute forty',
  injuryResistance: 'never misses a day',
};

const MINUS: Record<RatingKey, string> = {
  adaptability: 'hates a new patch',
  fortitude: 'can shrink on the big stage',
  consistency: 'is a coin toss night to night',
  teamPlayer: 'wants the gold',
  leadership: 'goes quiet when it gets hard',
  awareness: 'loses track of the jungler',
  laning: 'can be bullied early',
  teamFighting: 'gets lost in a 5v5',
  riskTaking: 'plays it very safe',
  positioning: 'gets caught out',
  skillShots: 'misses the big one',
  lastHitting: 'leaves farm behind',
  summonerSpells: 'burns Flash too early',
  stamina: 'fades late',
  injuryResistance: 'picks up knocks',
};

const PREFIX: Record<PlayerArchetype, string[]> = {
  exciting_newbie: ['Rookie', 'Young', 'Wide-Eyed'],
  high_iq_vet: ['Veteran', 'Wily', 'Seasoned'],
  late_bloomer: ['Late-Blooming', 'Self-Made', 'Patient'],
  lane_bully: ['Bruising', 'Aggressive', 'Relentless'],
  teamfight_carry: ['Late-Game', 'Big-Fight', 'Carrying'],
  mechanical_prodigy: ['Gifted', 'Flashy', 'Electric'],
  shotcaller: ['Commanding', 'Cerebral', 'Strategic'],
  mercenary: ['Freelance', 'Battle-Tested', 'Plug-and-Play'],
};

export function personaOf(p: Player): { title: string; line: string } {
  const sorted = [...RATING_KEYS].sort((a, b) => p.ratings[b] - p.ratings[a]);
  const [best, worst] = [sorted[0], sorted[sorted.length - 1]];
  const title = `${pick(PREFIX[p.archetype], 'prefix', p.pid)} ${pick(TITLE[best], 'title', p.pid, best)}`;
  const joiner = pick([', but ', ' and yet ', ', but also '], 'join', p.pid, best, worst);
  const flaw = MINUS[worst];
  return { title, line: `${p.ign} ${PLUS[best]}${joiner}${flaw}.` };
}
