import { OriginWish } from '../types';

/**
 * The cards of an Origin Run. Each choice carries what it leans the child towards, as space-separated
 * tags: r: role, c: champion class, t: hidden trait, h: home region, w: unfinished wish.
 */
export interface OriginCard {
  id: string;
  age: number;
  time: string;
  scene: string;
  /** A choice with `or` is a gamble: it leans one way if it pays off and the other if it doesn't. */
  choices: [{ label: string; lean: string; or?: string }, { label: string; lean: string; or?: string }];
}

type Row = [number, string, string, string, string, string, string];

const ROWS: Row[] = [
  // Age 12
  [12, 'Saturday, 9 a.m.', 'The family computer is free for one hour.', 'Play ranked', 'r:MID t:gamer', 'Watch pro games', 'r:SUP t:quick_study'],
  [12, 'After school', 'Your cousin offers to teach you the game.', 'Learn their champion', 'r:TOP c:Fighter t:metronome', 'Pick your own', 'r:MID c:Mage t:trendsetter'],
  [12, 'Recess', 'Two kids need a fifth for a game tonight.', 'Take whatever role is left', 'r:SUP t:locker_room_glue', 'Only if you get to carry', 'r:ADC t:diva'],
  [12, 'Sunday evening', 'Your first loss streak. Six in a row.', 'Queue again', 't:streaky t:iron_man', 'Go outside', 't:metronome'],
  [12, 'Birthday', 'You can have one thing.', 'A better mouse', 'c:Assassin r:MID', 'A headset to hear your team', 'c:Support r:SUP'],
  [12, 'Moving day', 'The family is moving for work.', 'A flat above a PC café in Seoul', 'h:KR t:iron_man', 'A quiet town outside Copenhagen', 'h:EU t:slow_starter'],
  [12, 'Summer', 'Your grandparents take you in until September.', 'São Paulo, shared computer', 'h:BR t:upset_artist', 'Toronto, no curfew', 'h:NA t:late_night'],
  [12, 'Night', 'The internet drops mid-game, again.', 'Practise last-hitting offline', 'r:ADC t:metronome', 'Read about team comps', 'r:SUP t:quick_study'],
  [12, 'Lunch', 'A classmate says your main is for cowards.', 'Prove them wrong for a month', 't:grudge_holder c:Tank r:TOP', 'Switch mains', 't:trendsetter'],
  [12, 'Dinner', 'Dad asks what you find so interesting in it.', 'Explain the jungle for an hour', 'r:JGL t:overthinker', '“Winning.”', 't:closer r:ADC'],

  // Age 13
  [13, '7:30 a.m.', 'A tournament at the mall clashes with a maths test.', 'Sit the test', 't:practice_hero t:metronome', 'Skip it', 't:upset_artist t:clutch'],
  [13, 'Voice chat', 'A teammate is crying after throwing the game.', 'Tell them it’s fine', 't:locker_room_glue r:SUP', 'Show them the mistake', 't:quick_study r:JGL'],
  [13, 'Library', 'You find a notebook of someone’s jungle paths.', 'Memorise it', 'r:JGL t:slow_starter', 'Draw your own', 'r:JGL t:trendsetter'],
  [13, 'Ranked', 'A stranger flames you in all chat.', 'Mute and keep farming', 'r:ADC t:metronome', 'Invite them to a duel', 'r:TOP t:grudge_holder c:Fighter'],
  [13, 'Weekend', 'A local team needs a substitute.', 'Sit and watch for a chance', 't:clutch', 'Ask to start or nothing', 't:early_demon t:diva'],
  [13, 'Kitchen table', 'Mum offers lessons: piano or boxing.', 'Piano', 'c:Mage r:MID t:overthinker', 'Boxing', 'c:Fighter r:TOP t:comeback_king'],
  [13, 'Winter', 'The heating is broken and your hands are numb.', 'Play anyway', 't:iron_man', 'Draw up strategies in bed', 'r:SUP t:quick_study'],
  [13, 'Stream', 'Your first viewer asks you to play something flashy.', 'Give them a show', 'c:Assassin t:coin_flipper', 'Play to win', 't:closer'],
  [13, 'Holiday', 'A Ho Chi Minh City café runs a midnight cup.', 'Enter it', 'h:VN t:late_night c:Assassin', 'Watch from the back', 'h:VN t:quick_study'],
  [13, 'Bus', 'You can sit with the older players or alone with replays.', 'The older players', 't:locker_room_glue', 'The replays', 't:overthinker t:easy_to_read'],

  // Age 14
  [14, '1:40 a.m.', 'Your mum is standing in the doorway. The ranked game is 38 minutes in.', 'Finish the game', 't:late_night', 'Log off', 't:metronome'],
  [14, 'Match day', 'Your team is down 8,000 gold and one wants to surrender.', 'Vote no', 't:comeback_king r:TOP', 'Vote yes and reset', 't:fades_late t:early_demon'],
  [14, 'Forum', 'Someone posts a clip of your worst death.', 'Laugh with them', 't:locker_room_glue', 'Practise that fight for a week', 't:overthinker t:clutch'],
  [14, 'Scrim', 'Your jungler wants every wave for themselves.', 'Give it up', 'r:SUP t:upset_artist', 'Tell them no', 'r:ADC t:diva c:Marksman'],
  [14, 'Draft', 'The captain asks you to play a champion you hate.', 'Learn it tonight', 't:quick_study c:Tank', 'Play your own anyway', 't:stuck_in_past c:Fighter'],
  [14, 'Final', 'Last game, last fight, you have the flash.', 'Go in first', 'c:Tank r:JGL t:clutch', 'Wait for the perfect angle', 'c:Marksman r:ADC t:shaky_hands'],
  [14, 'Term report', 'Your grades have slid.', 'Cut back until exams', 't:metronome t:slow_starter', 'Promise, then don’t', 't:late_night t:burnout'],
  [14, 'Holiday', 'A boot camp in Shanghai has one free bed.', 'Go', 'h:CN t:iron_man c:Fighter', 'Stay with your team', 't:locker_room_glue'],
  [14, 'Online', 'A rival you beat asks to team up.', 'Say yes', 't:upset_artist', 'Say never', 't:grudge_holder'],
  [14, 'Kitchen', 'Your sister bets you can’t go a week without it.', 'Take the bet and win', 't:closer t:metronome', 'Lose it on day two', 't:streaky'],

  // Age 15
  [15, '4 p.m.', 'A semi-pro coach watches one game of yours.', 'Play your safest style', 't:practice_hero r:TOP', 'Play your wildest', 't:gamer c:Assassin r:MID'],
  [15, 'Tournament', 'You meet your online duo in person. They are nothing like you pictured.', 'Stick together', 't:locker_room_glue', 'Find a better one', 't:flat_track_bully'],
  [15, 'Patch day', 'Your best champion is gutted.', 'Stay loyal', 't:stuck_in_past', 'Drop it the same hour', 't:trendsetter'],
  [15, 'Bedroom', 'You have played eleven hours today.', 'One more', 't:burnout t:late_night', 'Stretch and sleep', 't:metronome t:iron_man'],
  [15, 'LAN', 'The crowd is loud and your hands will not stop.', 'Turn the volume up', 't:playoff_riser', 'Ask for quiet', 't:stage_fright'],
  [15, 'Team chat', 'Nobody will make the calls.', 'Make them yourself', 'r:JGL t:closer', 'Do your job quietly', 'r:ADC t:metronome'],
  [15, 'Offer', 'A team in Istanbul will pay your train fare.', 'Take it', 'h:TR t:upset_artist', 'Wait for something closer', 't:practice_hero'],
  [15, 'Offer', 'A Taipei academy has a trial day.', 'Go and play mid', 'h:TW r:MID c:Mage', 'Go and play bot', 'h:TW r:ADC c:Marksman'],
  [15, 'Night', 'You lose the deciding game on your own mistake.', 'Watch it ten times', 't:overthinker t:shaky_hands', 'Delete the replay', 't:clutch'],
  [15, 'School gate', 'Friends want you at the river. Scrims start in ten minutes.', 'River', 't:fades_late t:locker_room_glue', 'Scrims', 't:iron_man'],

  // Age 16
  [16, 'Contract', 'An amateur side wants you to sign for no money.', 'Sign, for the games', 't:gamer t:upset_artist', 'Hold out', 't:diva'],
  [16, 'Qualifier', 'You are favourites against a side of unknowns.', 'Take them seriously', 't:closer', 'Try something silly', 't:coin_flipper c:Assassin'],
  [16, 'Locker room', 'The star of your team blames you in front of everyone.', 'Answer back', 't:grudge_holder r:TOP c:Fighter', 'Answer in the next game', 't:comeback_king r:ADC'],
  [16, 'Coach', '“Your laning is weak.”', 'Drill it every morning', 't:early_demon r:TOP', 'Win it later instead', 't:late_night t:slow_starter'],
  [16, 'Trial', 'Two teams, same afternoon.', 'The strong one, as a sub', 't:flat_track_bully', 'The weak one, as captain', 't:upset_artist r:JGL'],
  [16, 'Flight', 'A coach in Tokyo offers a room for the summer.', 'Fly out', 'h:JP t:quick_study r:SUP', 'Turn it down', 't:stuck_in_past'],
  [16, 'Flight', 'An uncle in Melbourne has spare desk space.', 'Move there', 'h:OCE t:comeback_king', 'Stay home', 't:metronome'],
  [16, 'Flight', 'A Buenos Aires side calls at midnight.', 'Pick up', 'h:LATAM t:late_night c:Assassin', 'Sleep, call back', 't:slow_starter'],
  [16, 'Game 3', 'One win each. Your captain looks at you.', '“Give me the carry.”', 't:clutch r:MID', '“I’ll set you up.”', 't:locker_room_glue r:SUP c:Support'],
  [16, 'Stream', 'Chat says you choke in big games.', 'Read every word', 't:stage_fright t:overthinker', 'Close the window', 't:playoff_riser'],

  // Age 17
  [17, 'Press', 'A reporter asks how good you are.', '“Best in my role.”', 't:diva t:playoff_riser', '“Ask me in a year.”', 't:quick_study'],
  [17, 'Agent', 'An agent says to drop your amateur friends.', 'Drop them', 't:flat_track_bully', 'Drop the agent', 't:locker_room_glue'],
  [17, 'Season end', 'Your wrist hurts and there are two games left.', 'Tape it and play', 't:iron_man t:shaky_hands', 'Sit out', 't:metronome'],
  [17, 'Final', 'You are two games down.', 'Change everything', 't:trendsetter t:comeback_king', 'Trust what got you here', 't:stuck_in_past t:clutch'],
  [17, 'Practice', 'Scrims are going better than matches ever have.', 'Enjoy it', 't:practice_hero', 'Scrim as if it counts', 't:gamer'],
  [17, 'Email', 'A school offers a scholarship if you stop playing.', 'Delete it', 't:clutch t:burnout', 'Keep it, just in case', 't:shaky_hands t:metronome'],
  [17, 'Solo queue', 'You reach the top of the ladder at 3 a.m.', 'Keep climbing', 't:streaky t:late_night', 'Stop while you’re there', 't:closer'],
  [17, 'Team', 'Your duo gets an offer and you don’t.', 'Cheer them on', 't:locker_room_glue r:SUP', 'Remember who scouted them', 't:grudge_holder'],
  [17, 'Stage', 'First match with cameras.', 'Wave to them', 't:playoff_riser c:Assassin', 'Never look up', 't:metronome c:Marksman'],
  [17, 'Draft night eve', 'You can’t sleep.', 'Play until sunrise', 't:late_night', 'Plan your first season', 't:overthinker t:slow_starter'],
];

export const ORIGIN_CARDS: OriginCard[] = ROWS.map(([age, time, scene, a, leanA, b, leanB], i) => ({
  id: `o${i}`,
  age,
  time,
  scene,
  choices: [
    { label: a, lean: leanA },
    { label: b, lean: leanB },
  ],
}));

/** Days that can go either way. They swap one trait for another and never touch rating or potential. */
const RISKY: [number, string, string, string, string, string, string, string][] = [
  [13, 'Arcade', 'An older kid bets a week of café time on one game.', 'Take the bet', 't:clutch', 't:shaky_hands', 'Walk away', 't:metronome'],
  [15, 'Tournament', 'Your coach wants to try something nobody has practised.', 'Go for it', 't:trendsetter', 't:coin_flipper', 'Stick to the plan', 't:practice_hero'],
  [16, 'Stream', 'A famous streamer offers to duo, live, in front of thousands.', 'Go live', 't:playoff_riser', 't:stage_fright', 'Not tonight', 't:overthinker'],
];

ORIGIN_CARDS.push(
  ...RISKY.map(([age, time, scene, a, win, lose, b, leanB], i): OriginCard => ({
    id: `risk${i}`,
    age,
    time,
    scene,
    choices: [
      { label: `${a} (a gamble)`, lean: win, or: lose },
      { label: b, lean: leanB },
    ],
  }))
);

/** Every run ends on one of these, which sets what the child still wants. */
export const WISH_CARDS: OriginCard[] = (
  [
    ['wish-friend', 'Your best friend signed a pro contract first. What do you text them?', '“See you on the Rift.”', 'beat_friend', '“Save me the trophy.”', 'title'],
    ['wish-wall', 'You can write one line on the wall above your desk.', '“All-League.”', 'all_league', '“MVP.”', 'mvp'],
    ['wish-family', 'Your family asks what would make it worth it.', '“Playing at Worlds.”', 'worlds', '“A contract that pays off the house.”', 'big_contract'],
    ['wish-idol', 'You meet your idol for ten seconds. What do you say?', '“I’ll take your trophy.”', 'title', '“You’ll vote me MVP.”', 'mvp'],
    ['wish-rival', 'The kid who always beat you shakes your hand.', '“Next time it’s me.”', 'beat_friend', '“Next time it’s Worlds.”', 'worlds'],
  ] as [string, string, string, OriginWish, string, OriginWish][]
).map(([id, scene, a, wishA, b, wishB]) => ({
  id,
  age: 17,
  time: 'Before the draft',
  scene,
  choices: [
    { label: a, lean: `w:${wishA}` },
    { label: b, lean: `w:${wishB}` },
  ],
}));

export const WISH_TEXT: Record<OriginWish, string> = {
  beat_friend: 'Beat the friend who made it first',
  title: 'Lift the trophy',
  all_league: 'Make All-League',
  mvp: 'Win MVP',
  worlds: 'Play at Worlds',
  big_contract: 'Sign a contract that pays off the house',
};
