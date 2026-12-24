import React from 'react';
import { Check, TriangleAlert } from 'lucide-react';

/** Shows that the league is saved automatically after every change, and when it last was. */
export const SaveStatus: React.FC<{ savedAt: Date | null; failed: boolean }> = ({
  savedAt,
  failed,
}) => {
  if (failed) {
    return (
      <span className="save-status failed" title="Your league is not being saved">
        <TriangleAlert size={13} /> Not saved
      </span>
    );
  }
  if (!savedAt) return <span className="save-status">Saving…</span>;
  const time = savedAt.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  return (
    <span className="save-status" title={`Saved on this device at ${time}`}>
      <Check size={13} />
      <span key={savedAt.getTime()} className="save-word">
        Saved
      </span>
      <span className="save-time">{time}</span>
    </span>
  );
};
