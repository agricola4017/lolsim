import React from 'react';

const GLOSSARY = {
  impact: 'How much a player helps their team win, next to others in the same role. 100 is average.',
  hype: 'How excited fans are about your club. It grows with wins and brings in more money.',
  token: 'A growth token makes a gain more likely, and a decline less likely, for one player this offseason. Quests pay them out in pieces.',
  focus: 'The one player your coaches spend extra time on. They get better odds in the offseason.',
  potential: 'How good a player could become. It is a range until your scouts know more.',
  teamOvr: 'How strong your five starters are together, including any who play out of role.',
} as const;

/** A word from the game that explains itself when tapped or pointed at. */
export const Term: React.FC<{ of: keyof typeof GLOSSARY; children: React.ReactNode }> = ({ of, children }) => (
  <span className="term" title={GLOSSARY[of]}>
    {children}
  </span>
);
