import { TRAITS } from '../engine/traits';
import { Player, ROLE_LABELS, TraitId } from '../types';

/** The words for season events. Rumours are always told as rumours. */
export const TEXT = {
  midseason: {
    grade: (ign: string, grade: number) =>
      `${ign} ${['A: “the best I’ve played.”', 'B+: “solid half.”', 'B: “steady enough.”', 'C: “I owe the team more.”', 'D: “rough, honestly.”'][grade]}`,
    ask: (grades: string[], low: string) => ({
      title: 'Midseason review',
      text: `Your starters grade their half. ${grades.join(' ')} What do you promise for the second half?`,
      choices: [
        { id: 'playoffs', label: 'Promise playoffs' },
        { id: 'back', label: `Back ${low}` },
        { id: 'rest', label: 'Lighter weeks' },
        { id: 'none', label: 'Promise nothing' },
      ],
    }),
    promisedPlayoffs: 'You promised the room a playoff place.',
    playoffsKept: 'The playoff promise was kept. The room believes you.',
    playoffsBroken: 'The playoffs were promised and missed. It was noticed.',
    backed: (ign: string) => `You told ${ign} the job is theirs for the season.`,
    jobKept: (ign: string) => `${ign} kept the job, as you said.`,
    jobBroken: (ign: string) => `${ign} was told the job was safe, and lost it anyway.`,
    rested: 'Scrim hours cut for a week. Everyone looks fresher.',
  },
  bootcamp: {
    ask: (next: string) => ({
      title: 'Bootcamp week',
      text: `A free week. Solo queue sharpens champions but tires the starters, a retreat lifts the mood, and film study gives an edge against ${next}.`,
      choices: [
        { id: 'soloq', label: 'Solo queue' },
        { id: 'retreat', label: 'Team retreat' },
        { id: 'film', label: 'Film study' },
        { id: 'stay', label: 'Stay home' },
      ],
    }),
    soloq: 'Bootcamp: long nights in solo queue. Champion pools are sharper, legs are heavier.',
    retreat: 'Bootcamp: a week away from screens. The team came back closer.',
    film: (next: string) => `Bootcamp: the whole week went on ${next}.`,
  },
  documentary: {
    ask: (picks: { pid: number; ign: string }[]) => ({
      title: 'Documentary crew',
      text: 'A crew wants to follow one player for five matches. Win three with them on screen and the fans fall for it.',
      choices: [...picks.map((p) => ({ id: `p${p.pid}`, label: p.ign })), { id: 'no', label: 'No cameras' }],
    }),
    started: (ign: string) => `The cameras are on ${ign} for the next five matches.`,
    scene: (n: number, ign: string, line: string, won: boolean) =>
      `Documentary, scene ${n}: ${ign} goes ${line} in a ${won ? 'win' : 'loss'}.`,
    benched: (n: number, ign: string) => `Documentary, scene ${n}: ${ign} watches from the bench.`,
    hit: (ign: string) => `The ${ign} documentary is a hit.`,
    flop: (ign: string) => `The ${ign} documentary is hard to watch. ${ign} has stopped taking questions.`,
  },
  proveIt: {
    ask: (sub: string, starter: string) => ({
      title: 'Prove it',
      text: `${sub} asks for three starts in place of ${starter}. Outplay what ${starter} has been doing and the job is theirs.`,
      choices: [
        { id: 'start', label: 'Three starts' },
        { id: 'no', label: 'Not now' },
      ],
    }),
    started: (sub: string, starter: string) => `${sub} gets three starts to take the job from ${starter}.`,
    kept: (sub: string, starter: string) => `${sub} did it. The job is theirs, and ${starter} is on the bench.`,
    back: (sub: string, starter: string) => `${sub} had three matches. ${starter} takes the job back.`,
  },
  calledOut: {
    ask: (star: string, club: string, target: string) => ({
      title: 'Called out',
      text: `${star} of ${club} told a stream that ${target} is overrated. Answering yourself thrills fans but fires ${club} up. Letting ${target} answer gives them something to play for, and to lose.`,
      choices: [
        { id: 'quiet', label: 'Stay quiet' },
        { id: 'answer', label: 'Answer it' },
        { id: 'let', label: `Let ${target}` },
      ],
    }),
    answered: (club: string) => `You answered ${club} in public. They have saved the clip.`,
    theirs: (ign: string) => `${ign} promised to settle it on the Rift.`,
    backedIt: (ign: string) => `${ign} backed up every word.`,
    ate: (ign: string) => `${ign} talked, lost, and has gone quiet.`,
  },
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
