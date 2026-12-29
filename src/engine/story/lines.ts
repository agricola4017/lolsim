/**
 * The play-by-play booth's lines. {k} killer, {v} victim, {kc}/{vc} their champions, {j} jungler,
 * {t} the team that did it, {o} the other team, {a}/{b} two teammates. Lines never gender a player.
 */
import { PlaystyleId } from '../../types';


export const FIRST_BLOOD = {
  solo: [
    '{k} ({kc}) takes down {v} ({vc}) in a solo kill!',
    '{k} finds the angle on {v} and needs no help at all.',
    '{v} steps one minion too far and {k} ends the trade.',
    '{k} all-ins at the first window and {v} has no answer.',
    'A clean 1v1: {k} on {kc} strikes first.',
    '{k} dodges the key spell, turns, and drops {v}.',
    '{v} burns everything and {k} still has one auto left.',
    '{k} sets the tone early, alone, on {kc}.',
    'The wave crashes, {k} pounces, and {v} goes down.',
    '{k} reads {v} perfectly. One on one, no contest.',
    '{v} thought that trade was over. {k} did not.',
    'Level spike, engage, done: {k} solos {v}.',
    '{k} baits the cooldown and punishes {v} for it.',
    'Nobody else in frame: {k} takes {v} apart.',
    '{kc} hits the breakpoint and {k} wastes no time on {v}.',
    '{k} walks up like it is nothing and {v} pays.',
  ],
  gank: [
    '{k} ({kc}) takes down {v} ({vc}) in a gank!',
    'The gank lands! {k} gets first blood off {v}.',
    '{v} had no ward there, and {t} knew it. {k} cashes in.',
    '{t} collapse from the river and {k} finishes {v}.',
    'A perfect lane gank: {v} is caught and {k} collects.',
    '{t} draw it up early. {k} gets the gold, {v} the grey screen.',
    'The brush was not empty. {k} takes down {v}.',
    '{v} is pushed up and {t} make them regret it.',
    'Flash burned, then burned again: {k} runs down {v}.',
    '{t} strike first with numbers, {k} on the finish.',
    'A patient path pays off and {k} drops {v}.',
    '{v} hears the pings a second too late. {k} is already there.',
  ],
  dive: [
    '{k} ({kc}) takes down {v} ({vc}) under their own tower!',
    'No respect for the turret: {t} dive {v} and {k} gets it.',
    '{t} crash the wave and dive. {v} cannot escape.',
    'A textbook tower dive opens the scoring for {k}.',
    '{v} thought the turret was safe. {k} disagrees.',
    '{k} takes one tower shot, then takes {v}.',
    'Brave and clean: first blood to {k} under the turret.',
    '{t} juggle the aggro perfectly and {v} falls.',
  ],
  pick: [
    '{k} ({kc}) takes down {v} ({vc})!',
    '{v} is caught walking alone and {k} punishes it.',
    'One bad step from {v}, one quick answer from {k}.',
    '{t} spring the trap. {k} claims first blood.',
    '{k} lies in wait and {v} strolls right in.',
    'Caught out! {v} hands {k} the first gold of the game.',
    '{t} spot the straggler. {k} does the rest.',
    '{v} goes to drop a ward and never comes back.',
  ],
  teamfight: [
    '{k} ({kc}) takes down {v} ({vc}) as the river erupts!',
    'An early brawl breaks out and {k} draws first on {v}.',
    'Everyone shows up, and {k} leaves with first blood.',
    'The first real skirmish goes {t}\'s way: {k} drops {v}.',
    'Chaos early! {k} comes out of it with {v}\'s gold.',
    '{v} is first down in a messy scrap, {k} on the finish.',
  ],
};

export const SOLO = [
  '{k} ({kc}) outplays {v} ({vc})!',
  '{k} wins the duel with a sliver to spare over {v}.',
  '{v} takes the fight and {k} was waiting for it.',
  '{k} sidesteps, turns, and deletes {v}.',
  '{k} on {kc} is simply faster than {v}.',
  '{v} overcommits and {k} makes it cost everything.',
  '{k} juggles the cooldowns and leaves {v} with none.',
  'No help needed: {k} runs {v} down.',
  '{k} flashes in, finishes, and walks back to lane.',
  '{v} had the lead in health. {k} had the hands.',
  '{k} bullies the matchup and {v} goes down again.',
  '{k} times the power spike to the second against {v}.',
  '{v} will want to watch that one back. {k} will too.',
  '{k} holds the last spell just long enough for {v}.',
  '{kc} in {k}\'s hands leaves {v} no room to breathe.',
  '{k} turns a losing trade into a kill on {v}.',
  '{v} blinks first and {k} takes it.',
  'Pure mechanics from {k}. {v} never touched the second button.',
  '{k} zones {v} off the wave, then off the map.',
  'A duel for the highlight reel, and {k} owns it.',
  '{k} spots the missing summoner and goes. {v} falls.',
  '{v} goes for the hero play. {k} writes a different ending.',
  '{k} makes the side lane a very lonely place for {v}.',
  '{k} and {v} trade everything. Only {k} walks away.',
];

export const GANK = [
  '{j} ganks {v}. The kill goes to {k}.',
  '{j} arrives from behind and {k} closes out {v}.',
  '{j} threads the river and serves up {v} for {k}.',
  '{t} camp the lane and {k} collects on {v}.',
  '{j} finds the flank. {v} has nowhere to go, {k} finishes.',
  '{v} is shoved in and {j} was counting on it. {k} takes it.',
  'A lane gank from {j} turns into gold for {k}.',
  '{j} shows up unannounced and {k} thanks them for {v}.',
  '{t} read the ward timer and catch {v}. {k} on the kill.',
  '{j} holds the crowd control until {v} has no flash. {k} finishes.',
  '{v} pushed with no vision. {j} and {k} say thank you.',
  'The path was hidden, the gank was not subtle. {k} drops {v}.',
  '{j} dives in from the tri-brush and {k} mops up.',
  '{t} turn up the pressure and {v} is the one who cracks.',
];

export const DIVE = [
  '{t} dive {v} under the tower. The kill goes to {k}.',
  '{t} stack the wave and dive. {k} finishes {v}.',
  'The turret fires, {t} do not care, {k} takes {v}.',
  '{v} hugs the tower and it is not enough. {k} gets through.',
  'A crisp dive: {k} walks out, {v} does not.',
  '{t} trade the tower aggro like a relay and {k} drops {v}.',
  '{v} thought home turf was safe. {t} thought otherwise.',
  'Four eyes on {v}, one kill for {k}, right under the turret.',
  '{t} force it under the tower and {k} times it perfectly.',
  '{k} steps in as the last shot charges and steps out with {v}.',
];

export const PICK = [
  '{t} pick off {v}. The kill goes to {k}.',
  '{v} wanders into the dark and {k} is standing there.',
  '{t} set the ambush and {v} walks into it. {k} finishes.',
  '{v} is caught between camps. {k} takes the gold.',
  '{t} sweep the ward, wait, and catch {v} for {k}.',
  'Rotating alone costs {v}. {k} sends them home.',
  '{v} face-checks the brush. {k} was in it.',
  '{t} isolate {v} and {k} makes it quick.',
  'One hook, one kill: {t} drag down {v}, {k} on the finish.',
  '{v} stays for one last wave and {k} makes them pay.',
  '{t} smell the greed. {k} takes {v} on the retreat.',
  '{v} is late to regroup and never makes it. {k} collects.',
];

export const TEAMFIGHT = [
  '{t} win a decisive 5v5 teamfight ({score}), led by {k} ({kc})!',
  '{k} carves through the fight and {t} take it {score}.',
  '{t} pop off {score} with {k} doing the damage.',
  '{k} finds the backline. {t} win the fight {score}.',
  'The engage is perfect, {k} cleans up, {t} go {score}.',
  '{t} turn the fight on its head: {score}, {k} at the center.',
  '{k} on {kc} decides it. {t} walk away {score} up.',
  '{t} kite it out and {k} picks them off one by one, {score}.',
  '{o} commit and lose it all. {k} leads {t} to a {score} fight.',
  'A wombo combo lands and {k} sweeps up. {t}, {score}.',
  '{k} waits for the big cooldowns, then walks in. {t} win {score}.',
  '{t} hold formation and {k} shreds the front line, {score}.',
  'Total collapse from {o} as {k} runs the fight. {score}.',
  '{k} has the fight of the night so far: {t} win it {score}.',
  '{t} catch {o} split and punish it {score}, {k} leading.',
  '{k} survives on a pixel and {t} come out {score} ahead.',
  'Five on five, and {t} want it more. {score}, led by {k}.',
  '{t} pin {o} in the choke and {k} does the rest: {score}.',
];

export const ACE = [
  'ACE! {t} win the fight ({score}), led by {k} ({kc})!',
  'ACE! Not one of {o} is left standing. {k} leads the charge.',
  'ACE! {k} hunts down the last of them and {t} own the map.',
  'ACE! {t} leave nobody, and {k} is the reason.',
  'ACE! A {score} demolition with {k} in the middle of it.',
  'ACE! {o} go grey one by one as {k} runs wild.',
  'ACE! {k} slams the door. {t} can take whatever they like.',
  'ACE! That was surgical from {t}, {k} holding the scalpel.',
];

export const HERALD = [
  '{t} secure the Rift Herald for early tower pressure.',
  '{j} brings down the Herald and {t} have a key for any turret.',
  '{t} pocket the Herald while {o} are looking elsewhere.',
  'Herald to {t}. Somebody\'s plates are about to vanish.',
  '{t} win the river and take the Herald home.',
  '{j} smites the Herald clean. Tower pressure coming.',
  '{t} trade nothing for the Herald. Very tidy.',
  'The top side belongs to {t}: the Herald is theirs.',
  '{t} set up first and {o} cannot contest the Herald.',
  '{j} picks up the Eye and starts looking for a lane to break.',
];

export const DRAGON = [
  '{t} secure Dragon #{n}.',
  '{t} take the dragon and their #{n} buff with it.',
  'Dragon #{n} falls to {t}.',
  '{j} smites it: #{n} for {t}.',
  '{t} stack up: that is drake number {n}.',
  '{o} give it up without a fight. {t} at #{n}.',
  '{t} control the pit and collect Dragon #{n}.',
  'Vision wins it: {t} take dragon #{n}.',
  '{t} slip in early and bank Dragon #{n}.',
  'Another one for the collection. {t} have {n}.',
  '{t} burn it down before {o} arrive. Dragon #{n}.',
  '{t} hold the river and the drake: #{n}.',
];

export const SOUL = [
  '{t} lock in DRAGON SOUL (Dragon #4)!',
  'SOUL! {t} complete the set and the clock starts ticking on {o}.',
  'DRAGON SOUL for {t}. {o} need a miracle or a very fast finish.',
  '{j} smites the fourth and {t} have the Soul.',
  'That is the Soul. {t} fight on better terms from here.',
  '{t} take Soul point all the way home. {o} could not stop it.',
];

export const ELDER = [
  '{t} claim ELDER DRAGON! Massive execute buff active.',
  'ELDER for {t}. Anything low is as good as gone.',
  '{t} take the Elder, and with it, probably the game.',
  'The Elder falls to {t}. {o} cannot afford a single fight now.',
  '{j} secures the Elder. The execute is live.',
  'ELDER DRAGON to {t}! This is the moment of the match.',
];

export const BARON = [
  '{t} slay BARON NASHOR! Power play siege begins.',
  'BARON to {t}! The lanes are about to get very crowded.',
  '{j} smites the Baron and {t} go hunting turrets.',
  '{t} sneak the Baron while {o} are a step behind.',
  'Nashor is down. {t} have three minutes to make it count.',
  '{t} bait, turn, and take Baron.',
  'The purple glow is on {t}. {o} must hold.',
  '{t} force the Baron and get away with it.',
  '{t} melt Nashor before {o} can blink.',
  '{t} earn the Baron the hard way and start the march.',
];

export const STEAL = [
  ' {thief} ({c}) steals it from {t}!',
  ' STOLEN by {thief} on {c}, right out of {t}\'s hands!',
  ' {thief} dives the pit and steals it from {t}!',
  ' But {thief} ({c}) wins the smite of their life against {t}!',
  ' {thief} steals it from {t} and the desk is on its feet!',
  ' Robbery! {thief} takes it from under {t}\'s noses.',
];

export const FIRST_TOWER = [
  '{t} take First Tower gold!',
  '{t} crack the first tower of the game.',
  'First tower goes to {t}, and the map opens up.',
  '{t} shave the plates and claim the first tower.',
  'The first tower crumbles. {t} collect the bonus.',
  '{t} strike first on structures: first tower down.',
];

export const OUTER_TOWER = [
  '{t} knock down an outer turret (Towers: {n}).',
  '{t} take another outer turret. {n} now.',
  '{o} lose an outer turret and more of their vision. ({n})',
  '{t} rotate fast and topple an outer. ({n})',
  'Outer turret down for {t}, {n} in all.',
  '{t} press the side lane and it gives way. ({n})',
  '{t} trade objectives for stone: turret number {n}.',
  '{o} cannot be everywhere. {t} go to {n} towers.',
];

export const INNER_TOWER = [
  '{t} destroy a Tier-2 inner turret (Towers: {n}).',
  '{t} push the second tier. {n} towers.',
  'An inner turret falls and {o}\'s jungle is open. ({n})',
  '{t} siege down the inner turret, {n} now.',
  '{t} tighten the noose: inner turret number {n}.',
  '{o} retreat again as {t} take the inner. ({n})',
  '{t} knock out the tier two without losing a soul to it. ({n})',
  'The map keeps shrinking for {o}. {t} at {n} towers.',
];

export const BASE_TOWER = [
  '{t} crack the base and take an Inhibitor turret!',
  '{t} are up the ramp: inhibitor turret down.',
  '{o}\'s walls are breached. The inhibitor turret falls.',
  '{t} knock on the door and the door gives way.',
  '{t} force the base and take the inhibitor turret.',
  'The siege reaches {o}\'s base. {t} take the turret.',
];

export const INHIBITOR = [
  '{t} destroy an Inhibitor! Super minions marching in.',
  'Inhibitor down! {t}\'s super minions start the clock on {o}.',
  '{t} smash the inhibitor. {o} now fight the waves too.',
  'There goes the inhibitor, and {o}\'s breathing room.',
  '{t} take out the inhibitor and back off, patient and cruel.',
  'Super minions on the way: {t} have opened the floodgate.',
];

export const NEXUS_TOWER = [
  '{t} drop a Nexus turret! Base is wide open!',
  'A Nexus turret falls. {o} are hanging on by a thread.',
  '{t} chip a Nexus turret down. This is nearly it.',
  '{t} are at the Nexus and one turret is gone!',
  '{o} can see the end from here. Nexus turret down.',
  '{t} tear into the heart of the base.',
];

export const VICTORY = {
  stomp: [
    'VICTORY! {team} end it at {m}:00 and it was never close.',
    'VICTORY! {team} flatten the Nexus in {m} minutes. Ruthless.',
    'VICTORY! A {m}-minute clinic from {team}.',
    'VICTORY! {team} barely broke a sweat. {m}:00.',
    'VICTORY! {team} close it at {m}:00 and make it look easy.',
    'VICTORY! Over in {m}. {team} took everything on the map.',
  ],
  comeback: [
    'VICTORY! {team} come all the way back and take the Nexus at {m}:00!',
    'VICTORY! From the brink to the Nexus: {team}, {m}:00.',
    'VICTORY! {team} refused to lose. It ends at {m}:00.',
    'VICTORY! Down and out, and then not: {team} at {m}:00.',
    'VICTORY! {team} steal back a game that looked gone. {m}:00.',
    'VICTORY! What a turnaround. {team} finish it at {m}:00.',
  ],
  long: [
    'VICTORY! {team} finally break through at {m}:00!',
    'VICTORY! After {m} long minutes, {team} get the Nexus.',
    'VICTORY! {team} outlast everyone. {m}:00.',
    'VICTORY! A {m}-minute epic goes to {team}.',
    'VICTORY! One last wave, one last fight: {team} at {m}:00.',
    'VICTORY! {team} win the marathon at {m}:00.',
  ],
  even: [
    'VICTORY! {team} destroy the Nexus at {m}:00!',
    'VICTORY! {team} take it at {m}:00.',
    'VICTORY! The Nexus falls to {team} at {m}:00.',
    'VICTORY! {team} shut the door at {m}:00.',
    'VICTORY! {team} find the finish at {m}:00.',
    'VICTORY! {team} earn it, Nexus down at {m}:00.',
  ],
};

/** Short color added to a kill when something about it is worth saying. */
export const TAILS = {
  shutdown: [
    'Shutdown! {v}\'s run of {n} ends here.',
    'The bounty on {v} is claimed.',
    'That ends a tear from {v}.',
    '{v} had not died in {n} kills. Until now.',
    'Huge shutdown gold changes hands.',
    'The hot hand goes cold.',
  ],
  spree3: [
    '{k} is on a spree.',
    '{k} is heating up.',
    'Three without dying for {k}.',
    '{k} is starting to feel it.',
    'Somebody should slow {k} down.',
    '{kc} is getting very big.',
  ],
  spree5: [
    '{k} is unstoppable!',
    '{n} straight for {k}. Nobody has an answer.',
    '{k} is running this game.',
    'That bounty on {k} is enormous.',
    '{k} is playing a different match.',
    'This is {k}\'s Rift now.',
  ],
  payback: [
    'Payback for earlier.',
    '{k} had not forgotten.',
    'Revenge, served quickly.',
    'The score between those two is settled, for now.',
    '{k} returns the favor.',
    'That one was personal.',
  ],
  nemesis: [
    '{k} has {v}\'s number: that is {n} times tonight.',
    '{v} keeps running into {k}. {n} times now.',
    'Again! {k} owns this matchup.',
    '{k} has taken up residence in {v}\'s head.',
  ],
  duo: [
    'Set up by {h}, naturally.',
    '{k} and {h} again, hand in glove.',
    'That is the {k}–{h} connection.',
    '{h} knew where {k} would be.',
    'No call needed between {k} and {h}.',
    'That pair again.',
  ],
  foe: [
    'Against old colors, too.',
    '{k} enjoys that one a little extra.',
    'History between {k} and {o}, and it shows.',
    '{o} know exactly what {k} can do. It did not help.',
    'A message to a former home.',
  ],
  comeback: [
    '{t} are not dead yet!',
    'A lifeline for {t}.',
    '{t} needed that badly.',
    'Is this the turn?',
    'Hope flickers for {t}.',
    '{k} refuses to go quietly.',
  ],
  upset: [
    'On paper that should not happen.',
    'The underdog bites.',
    '{k} is not reading the scouting reports.',
    'Reputations mean nothing to {k}.',
    'Ratings said {v}. The Rift said {k}.',
  ],
  signature: [
    'Nobody plays {kc} like {k}.',
    'Signature {kc}, signature finish.',
    'Ban it next time.',
    '{k} on the pet pick is a different animal.',
    'That is why {kc} is theirs.',
  ],
};

/** Color that depends on the killer's archetype. */
export const ARCHETYPE_KILL: Record<string, string[]> = {
  exciting_newbie: [
    'The kid has no fear.',
    '{k} plays like nobody told them to be nervous.',
    'Raw, loud, and it works.',
    'The crowd loves this youngster.',
    'Pure rookie audacity from {k}.',
    'One for the young one\'s highlight reel.',
  ],
  high_iq_vet: [
    '{k} saw that three moves ago.',
    'Old head, clean play.',
    'Experience, plain and simple.',
    '{k} did not rush a thing.',
    'That is a veteran\'s timing.',
    'A lesson from {k}, free of charge.',
  ],
  late_bloomer: [
    '{k} keeps getting better.',
    'Years of grinding show in that one.',
    'Where was this {k} two seasons ago?',
    'The late surge is real.',
    'Patience is paying off for {k}.',
  ],
  lane_bully: [
    '{k} takes the lunch money too.',
    'Pressure from the first second.',
    'Classic bully work.',
    '{k} never lets a lane breathe.',
    'No mercy in that lane.',
    '{k} smelled weakness.',
  ],
  teamfight_carry: [
    'The damage from {k} is frightening.',
    '{k} is exactly where the carry should be.',
    'Ice cold under pressure.',
    'Give {k} a fight and {k} wins it.',
    'Positioning like a textbook.',
  ],
  mechanical_prodigy: [
    'Those hands!',
    'Frame-perfect from {k}.',
    'You cannot teach that.',
    '{k} presses buttons other people do not have.',
    'Slow it down and it still looks fast.',
    'Outrageous mechanics.',
  ],
  shotcaller: [
    'You can hear {k} calling it.',
    '{k} moved everyone like chess pieces.',
    'The call was perfect.',
    '{k} runs the map as much as the fight.',
    'General\'s work from {k}.',
  ],
  mercenary: [
    'That is what {k} was signed for.',
    'Money well spent.',
    'Hired hand, job done.',
    '{k} delivers on the contract.',
    'No sentiment, just results.',
  ],
};

/** A young player's or an old one's moment. */
export const YOUNG = ['{age} years old!', 'Not bad for {age}.', 'Remember the name: {k}.', '{k} is {age} and plays like 25.'];
export const OLD = ['Still got it at {age}.', '{age} and not finished.', 'Age is a number for {k}.', 'The old guard stands.'];

/** How a nickname is brought up, after a kill by that player. */
export const NICKNAMED = [
  '“{nick}” strikes.',
  'That is why they call {k} “{nick}”.',
  '“{nick}” lives up to the name.',
  'Classic “{nick}”.',
  'The crowd chants “{nick}”.',
  'Enter “{nick}”.',
];

/** A booth note before the first minion spawns. A duo's play is only named when they pull it off. */
export const PREGAME = {
  duoBoth: [
    'Duo against duo: {a} and {b} meet {c} and {d}.',
    'Two famous pairings tonight: {a}–{b} against {c}–{d}.',
    'Two pairs with their own tricks: {a}–{b} and {c}–{d}.',
  ],
  duo: [
    'Eyes on {a} and {b}, a pair with a trick of their own.',
    '{t} bring the {a}–{b} connection. {o} had better be ready.',
    '{a} and {b} start together. That usually means something.',
    'The double act is in the building: {a} and {b} both start.',
    '{o} drew up their plan around {a} and {b}.',
  ],
  revenge: [
    '{a} faces old teammates tonight.',
    'A reunion nobody at {o} wanted: {a} is back.',
    '{a} has circled this date ever since leaving {o}.',
    'Old colors across the Rift for {a}.',
  ],
  stars: [
    'The marquee lane: {a} against {b} at {role}.',
    'Clear your schedule for {a} versus {b}.',
    '{a} and {b}: the best two at {role} in the building.',
    'Somebody\'s {role} crown is on the line: {a} or {b}.',
    '{a} and {b} have the desk arguing already.',
  ],
  kids: [
    'A young {role} showdown: {a} versus {b}.',
    'Two kids, one lane: {a} and {b} at {role}.',
    'The future of the {role} role starts here: {a}, {b}.',
  ],
  hot: [
    '{a} arrives on a hot streak.',
    'Nobody has been in better form than {a}.',
    '{a} has been unplayable lately.',
    'Ride the wave: {a} is hot.',
  ],
  cold: [
    '{a} badly needs a big one tonight.',
    'All eyes on {a} to snap the slump.',
    '{a} is looking to shake off a cold spell.',
  ],
  decider: [
    'One game. Everything on it.',
    'No tomorrow for the loser.',
    'It all comes down to this.',
    'Silver scrapes. Deep breath.',
    'Five games it takes, and here is the fifth.',
  ],
  playoff: [
    'Playoff lights. Nerves on both sides.',
    'The regular season means nothing now.',
    'Win or start packing.',
    'This is where reputations are made.',
  ],
  plain: [
    '{t} and {o} are set. Let us see what the draft was worth.',
    'Minions on the way. {t} against {o}.',
    'Another chapter for {t} and {o}.',
    '{t} want a fast start against {o}.',
    'The Rift is warded and {t} meet {o}.',
    'Fresh patch, old grudges. Probably. Here we go.',
  ],
};

export const LANE_REPORT = {
  lead: [
    '15 minutes: {a} is {g} gold up on {b}.',
    'Lane check: {a} has {b} buried by {g}.',
    '{a} leads {b} by {g} and the gap is showing.',
    'The story so far is {a}, {g} ahead of {b}.',
    '{b} cannot keep up: {a} is up {g}.',
  ],
  even: [
    '15 minutes in and nobody is giving an inch.',
    'Dead even across the lanes at 15.',
    'A chess match so far. Nothing between them.',
    'The lanes are locked. Somebody has to blink.',
  ],
};

export const TURNAROUND = [
  '{t} have wiped out a {g} deficit. We have a game!',
  'The lead is gone: {t} were {g} down and now are not.',
  '{o} had this by {g}. Had.',
  'Momentum swings: {t} claw back {g}.',
  'From {g} behind, {t} are level. Unbelievable.',
];

export const DUO_PLAY = [
  '{a} and {b} hit the {play}! {t} surge.',
  'THE {play}! {a} and {b} pull it off and {t} are flying.',
  'There it is, the {play} from {a} and {b}. {t} catch fire.',
  '{a} starts it, {b} finishes it: the {play}. {t} surge.',
  'Nobody else can run it: {a} and {b} land the {play}!',
  '{o} knew the {play} was coming. {a} and {b} did it anyway.',
];

/** The first time a playstyle shows in a match: {p} the player, {c} their champion, {t} their club, {o} the other. */
export const STYLE_MOMENTS: Record<PlaystyleId, string[]> = {
  split: ['{p} is off on a side lane again, and {o} have to answer it.'],
  anchor: [
    '{p} soaks the whole dive and walks out. Anchor work.',
    '{o} throw everything at {p}, who is still standing.',
    'They came for {p} and left with nothing.',
  ],
  duelist: [
    'That is what {p} does: one against one, no help wanted.',
    '{p} wanted the duel, and got it.',
    'Never give {p} a fair fight.',
  ],
  ganker: [
    '{p} is in lane again. The {c} has not stopped moving.',
    'Another early visit from {p}.',
    '{p} lives in other people’s lanes.',
  ],
  farmer: [
    'All that farming pays off: {p} is huge now.',
    '{p} took the camps early and is taking the fights now.',
    'The full build on {p} is showing.',
  ],
  warden: [
    '{p} had that objective set up a minute early.',
    '{t} get the objective, the way {p} drew it up.',
    'Neutral objectives belong to {p} tonight.',
  ],
  roamer: [
    '{p} left mid to make that happen.',
    'Nobody tracked {p} walking out of mid.',
    '{p} shows up where the other side did not count on a mid laner.',
  ],
  assassin: [
    '{p} caught them alone. That is the job.',
    'One step out of position and {p} was there.',
    '{p} hunts, and {o} are the ones being hunted.',
  ],
  mage: [
    '{p} shapes the whole fight from the back.',
    'The fight ran straight into {p}’s {c}.',
    '{p} waited, and then decided it.',
  ],
  hypercarry: [
    '{p} is taking over. {o} waited too long.',
    'This is the part of the game {p} was drafted for.',
    'Late game, and {p} is the one nobody can stop.',
  ],
  bully: [
    '{p} is already bullying the lane.',
    'Early kill for {p}, who wants this over fast.',
    '{p} leans on the lane from the first wave.',
  ],
  safe: [
    'They jump {p}, and {p} is already gone.',
    '{o} had {p} caught, or thought they did.',
    '{p} simply does not get caught.',
  ],
  engage: [
    '{p} started that one, and {t} were ready.',
    '{p} goes in first.',
    'The {c} from {p} opens the fight.',
  ],
  protector: [
    '{p} pulls {m} out alive.',
    '{m} should be dead. {p} says no.',
    'Huge save from {p} on {m}.',
  ],
  rover: [
    '{p} has left bot lane to roam with the jungler.',
    'A support where nobody expected one: {p}.',
    '{p} is all over the map.',
  ],
};

export const SPLIT_TOWER = [
  '{p} takes a side tower alone while everyone else is elsewhere.',
  '{p} splits, and another {o} tower falls.',
  'Nobody went to stop {p}. Tower for {t}.',
  '{p} chews through a side lane on the {c}.',
];
