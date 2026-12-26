import React from 'react';
import { getStage } from '../../engine/stages';
import { FiredHero } from './FiredHero';
import { MarketHero } from './MarketHero';
import { OpeningHero } from './OpeningHero';
import { PlayoffAwardsHero } from './PlayoffAwardsHero';
import { PrepHero, PrepActions } from './PrepHero';
import { QualifierHero } from './QualifierHero';
import { ResignHero } from './ResignHero';
import { SeasonAwardsHero } from './SeasonAwardsHero';
import { SeasonHero } from './SeasonHero';
import { SeriesHero } from './SeriesHero';
import { SetupHero } from './SetupHero';
import { ClashHero } from './ClashHero';
import { clashSeries } from '../../engine/clash';
import { ClashPlan } from '../../types';
import { HeroProps } from './shared';
import { WorldsDrawHero } from './WorldsDrawHero';

export type NowProps = HeroProps & PrepActions & {
  planRow?: React.ReactNode;
  onSkipToFinal: () => void;
  onToMyMatch: () => void;
  onResign: (pid: number) => void;
  onCornerstone: (pid: number) => void;
  onShowTrophy: () => void;
  onTakeJob: (tid: number) => void;
  onClashPlan: (seriesId: string, plan: ClashPlan) => void;
};

/** What Home is about right now: one screen for each stage of the year. */
export const NowHero: React.FC<NowProps> = (props) => {
  switch (getStage(props.state)) {
    case 'fired':
      return <FiredHero {...props} />;
    case 'setup':
      return <SetupHero {...props} />;
    case 'opening':
      return <OpeningHero {...props} />;
    case 'season':
      return clashSeries(props.state) ? <ClashHero {...props} /> : <SeasonHero {...props} />;
    case 'season_awards':
      return <SeasonAwardsHero {...props} />;
    case 'playoffs':
    case 'worlds':
      return <SeriesHero {...props} />;
    case 'playoff_awards':
      return <PlayoffAwardsHero {...props} />;
    case 'window':
      return <PrepHero {...props} />;
    case 'qualifier':
      return <QualifierHero {...props} />;
    case 'worlds_draw':
      return <WorldsDrawHero {...props} />;
    case 'resign':
      return <ResignHero {...props} />;
    case 'market':
      return <MarketHero {...props} />;
  }
};
