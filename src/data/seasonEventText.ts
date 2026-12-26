import { TRAITS } from '../engine/traits';
import { Player, ROLE_LABELS, TraitId } from '../types';

/** The words for season events. Rumours are always told as rumours. */
export const TEXT = {
  mediaDay: {
    ask: (rival: string) => ({
      title: 'Media Day',
      text: `The cameras are on. Talk big and fans notice, but ${rival} will be fired up the first time you meet (+1 edge to them).`,
      choices: [
        { id: 'bold', label: 'Talk big' },
        { id: 'modest', label: 'Stay modest' },
      ],
    }),
    story: (team: string, rival: string) => `${team} talked big at Media Day. ${rival} took note.`,
  },
  kickoffCup: {
    ask: (kids: string[]) => ({
      title: 'Kickoff Cup',
      text: `A one-day cup that doesn’t touch your season. Play your starters for better odds, or give ${kids.join(', ')} a run.`,
      choices: [
        { id: 'starters', label: 'Starters' },
        { id: 'kids', label: 'Play the kids' },
      ],
    }),
    won: (team: string, prize: number) => `${team} won the Kickoff Cup and $${prize}K.`,
    reveal: (ign: string, trait: TraitId) => `The Kickoff Cup showed something in ${ign}: ${TRAITS[trait].name}.`,
  },
  lateArrival: {
    ask: (ign: string, sub: string, cost: number, broke: boolean) => ({
      title: 'Late arrival',
      text: `${ign}’s paperwork is stuck. Wait and ${sub} plays day 1, or pay $${cost}K to rush it.`,
      choices: [
        { id: 'wait', label: 'Wait' },
        { id: 'pay', label: `Pay $${cost}K`, disabled: broke },
      ],
    }),
    missed: (ign: string) => `${ign} misses day 1 while the paperwork clears.`,
  },
  rivalryWeek: {
    billed: (a: string, b: string, day: number) => `Rivalry Week: the league is billing ${a} against ${b} on day ${day}.`,
    result: (winner: string, loser: string) => `${winner} took the Rivalry Week match against ${loser}.`,
  },
  bounty: {
    posted: (team: string, n: number) => `${team} have won ${n} straight. There’s a price on their heads.`,
    claimed: (winner: string, loser: string, cash: number) => `${winner} ended ${loser}’s run and collected $${cash}K.`,
  },
  streakRuns: {
    unbeaten: (names: string) => `${names}, the last unbeaten, have lost.`,
    winless: (names: string) => `${names}, the last without a win, have got one.`,
  },
  homecoming: {
    story: (ign: string, club: string, day: number) => `${ign} returns to face ${club} for the first time on day ${day}.`,
    ask: (ign: string, visitor: string) => ({
      title: 'Homecoming',
      text: `${ign} is back with ${visitor}. A tribute pleases the fans, but it lifts ${ign}’s side (+1 edge to them).`,
      choices: [
        { id: 'tribute', label: 'Pay tribute' },
        { id: 'business', label: 'All business' },
      ],
    }),
  },
  fluWeek: {
    ask: (ign: string, sub: string) => ({
      title: 'Flu week',
      text: `${ign} is ill. Rest them and ${sub} plays the next match, or play them sick (−1.5 edge).`,
      choices: [
        { id: 'rest', label: `Rest, play ${sub}` },
        { id: 'play', label: 'Play sick' },
      ],
    }),
    rested: (ign: string, sub: string) => `${ign} sits out one match with the flu. ${sub} steps in.`,
    played: (ign: string) => `${ign} is playing the next match through the flu.`,
  },
  showmatch: {
    ask: (mine: string[]) => ({
      title: 'All-Star Showmatch',
      text: `${mine.join(' and ')} got the call. Going all out pleases the fans but costs you in your next match (−0.5 edge).`,
      choices: [
        { id: 'allout', label: 'Go all out' },
        { id: 'easy', label: 'Take it easy' },
      ],
    }),
    story: (side: string, mvp: string) => `${side} won the All-Star Showmatch. ${mvp} was named its MVP.`,
  },
  sponsorShoot: {
    ask: (rival: string, cash: number) => ({
      title: 'Sponsor shoot',
      text: `A sponsor wants a full day before you play ${rival}. $${cash}K now, −1 edge in that match.`,
      choices: [
        { id: 'take', label: `Take the $${cash}K` },
        { id: 'decline', label: 'Decline' },
      ],
    }),
    story: (cash: number) => `The squad spent a day on a sponsor shoot for $${cash}K.`,
  },
  academyCup: {
    ask: (choices: { id: string; label: string }[]) => ({
      title: 'Academy Cup',
      text: 'Which prospect do you feature? You’ll learn more about their ceiling.',
      choices,
    }),
    won: (team: string, ign: string) => `${team}’s ${ign} carried the Academy Cup.`,
    learned: (ign: string) => `Your coaches have a clearer read on ${ign}’s potential.`,
  },
  race: {
    clinched: (team: string) => `${team} have clinched a playoff place.`,
    out: (team: string) => `${team} can no longer make the playoffs.`,
  },
  spoilers: {
    story: (winner: string, loser: string) => `Spoiler: ${winner}, already out, beat ${loser} in the thick of the race.`,
  },
  rumours: {
    heard: (team: string, ign: string, day: number) =>
      day >= 16 ? `Talk is that ${team} could call about ${ign}.` : `Unconfirmed: ${team} may be watching ${ign}.`,
  },
  recordChase: {
    killsNear: (ign: string, n: number) => `${ign} is ${n} kills from a new season record.`,
    killsFell: (ign: string, old: number) => `${ign} broke the season kill record of ${old}.`,
    winsNear: (team: string, n: number) => `${team} are ${n} wins from a new season record.`,
    winsFell: (team: string, old: number) => `${team} broke the season record of ${old} wins.`,
  },
  tiebreaker: {
    story: (winner: string, loser: string, score: string) =>
      `Tiebreaker: ${winner} beat ${loser} (${score} kills) for the last playoff place.`,
  },
  pickOpponent: {
    ask: (usual: { tid: number; name: string; seed: number }, other: { tid: number; name: string; seed: number }) => ({
      title: 'Pick your opponent',
      text: 'You are the #1 seed, so you choose your semifinal. Whoever you pick takes it personally (+1 edge to them).',
      choices: [usual, other].map((t) => ({ id: String(t.tid), label: `#${t.seed} ${t.name}` })),
    }),
    story: (top: string, picked: string) => `${top} chose to face ${picked} in the semifinal.`,
  },
  hostCity: {
    story: (city: string, home?: string) =>
      home ? `The final is in ${city}, home crowd for ${home}.` : `${city} hosts the final.`,
  },
  travelPlan: {
    ask: (cost: number, broke: boolean) => ({
      title: 'Travel plan',
      text: `You’re going to Worlds. Fly out early for $${cost}K and get +1 edge in your first series.`,
      choices: [
        { id: 'early', label: `Fly early, $${cost}K`, disabled: broke },
        { id: 'normal', label: 'Normal flight' },
      ],
    }),
    story: () => 'The squad flew to Worlds early to settle in.',
  },
  newMoney: {
    story: (team: string, cash: number) => `A wealthy new owner has put $${cash}K into ${team} and wants to win now.`,
  },
  worldsStar: {
    ask: (star: Player, bid: number, from?: string) => ({
      title: 'Worlds star on the market',
      text: `${star.ign} (${ROLE_LABELS[star.role]}, ${star.region}, age ${star.age}, ${star.ratings.ovr} OVR) ${from ? `is leaving ${from}` : 'is a free agent'}. Other clubs will bid too. A bid needs the money free and a roster spot.`,
      choices: [
        { id: 'bid', label: `Bid $${bid}K a year` },
        { id: 'pass', label: 'Pass' },
      ],
    }),
    signed: (ign: string, team: string, amount: number, outbid: boolean) =>
      `${outbid ? 'You were outbid. ' : ''}${ign} signed with ${team} for $${amount}K a year.`,
    uncovered: (ign: string) => `Your bid for ${ign} couldn’t be covered.`,
    unsigned: (ign: string) => `No one met ${ign}’s price, so they are still a free agent.`,
  },
  charity: {
    ask: (cash: number) => ({
      title: 'Charity match',
      text: 'A charity wants your squad for a friendly. Which kind?',
      choices: [
        { id: 'hype', label: 'Fan day (more hype)' },
        { id: 'cash', label: `Sponsor gala ($${cash}K)` },
      ],
    }),
    story: (winner: string, foe: string, mvp?: string) =>
      `Charity match against ${foe}: ${winner} won${mvp ? `, ${mvp} stole the show` : ''}.`,
  },
};
