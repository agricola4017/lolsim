import React from 'react';
import { ARCHETYPE_LABELS, PlayerArchetype } from '../types';
import { ARCHETYPE_PROFILES } from '../engine/archetypes';
import { RATING_GROUPS } from '../engine/ratings';

const RATING_LABELS: Record<string, string> = RATING_GROUPS.flatMap((g) => g.keys).reduce(
  (acc, item) => {
    acc[item.key] = item.label;
    return acc;
  },
  {} as Record<string, string>
);

export interface ArchetypeBadgeProps {
  archetype: PlayerArchetype;
  compact?: boolean;
}

/**
 * Interactive Archetype pill with rich hover tooltip displaying Peak Age Window,
 * Breakthrough Bonus, Aging Resistance, and Signature Ratings.
 */
export const ArchetypeBadge: React.FC<ArchetypeBadgeProps> = ({ archetype, compact = false }) => {
  const profile = ARCHETYPE_PROFILES[archetype];
  const label = ARCHETYPE_LABELS[archetype];
  const sigLabels = profile.signatureRatings.map((k) => RATING_LABELS[k] ?? k).join(', ');
  const mentalResist = Math.round((1 - profile.mentalDeclineFactor) * 100);
  const mechResist = Math.round((1 - profile.mechDeclineFactor) * 100);

  return (
    <span className="archetype-tip-wrap" tabIndex={0}>
      <span
        className="badge archetype-badge"
        style={{
          cursor: 'help',
          fontSize: compact ? 10.5 : undefined,
        }}
      >
        {label}
      </span>
      <span className="archetype-tip-card" role="tooltip">
        <strong style={{ display: 'block', fontSize: 12.5, marginBottom: 3, color: 'var(--text-main)' }}>
          {label}
        </strong>
        <span style={{ display: 'block', fontSize: 11.5, color: 'var(--text-muted)', marginBottom: 6, whiteSpace: 'normal' }}>
          {profile.tagline}
        </span>
        <span style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 4, fontSize: 11 }}>
          <span>
            Peak: <strong>Ages {profile.peakStart}–{profile.peakEnd}</strong>
          </span>
          <span>
            Breakthrough: <strong style={{ color: 'var(--accent-green)' }}>+{Math.round(profile.breakthroughBonus * 100)}%</strong>
          </span>
          <span>
            Mental Aging: <strong>{mentalResist >= 80 ? 'Elite' : mentalResist >= 65 ? 'Strong' : 'Normal'}</strong>
          </span>
          <span>
            Mech Aging: <strong>{mechResist >= 25 ? 'Durable' : mechResist >= 10 ? 'Solid' : 'Fast'}</strong>
          </span>
        </span>
        <span style={{ display: 'block', fontSize: 10.5, color: 'var(--text-muted)', marginTop: 5, whiteSpace: 'normal' }}>
          Signature: <strong style={{ color: 'var(--text-main)' }}>{sigLabels}</strong>
        </span>
      </span>
    </span>
  );
};
