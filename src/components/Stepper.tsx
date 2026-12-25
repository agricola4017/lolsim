import React, { useId, useState } from 'react';
import { Minus, Plus } from 'lucide-react';
import { parseTyped, snapValue, stepValue, tidyNumber } from '../utils/stepper';

interface Props {
  label: string;
  value: number;
  onChange: (value: number) => void;
  min: number;
  max?: number;
  step: number;
  /** The grid typed numbers round to, if finer than the buttons' step. */
  typedStep?: number;
  /** Show and type the value multiplied by this, e.g. 100 for a 0-1 value shown as a percent. */
  scale?: number;
  suffix?: string;
  /** Quick choices, in the same units as value. */
  picks?: number[];
  help?: React.ReactNode;
  /** Shown beside the label, e.g. to mark a changed value. */
  mark?: React.ReactNode;
}

/** A number with big - and + buttons. Easy to use by thumb, and hard to change by accident. */
export const Stepper: React.FC<Props> = ({
  label,
  value,
  onChange,
  min,
  max = Number.MAX_SAFE_INTEGER,
  step,
  typedStep = step,
  scale = 1,
  suffix = '',
  picks,
  help,
  mark,
}) => {
  const id = useId();
  /** What's being typed. Null when the box shows the value. */
  const [draft, setDraft] = useState<string | null>(null);
  const range = { min, max, step };
  const show = (v: number) => String(tidyNumber(v * scale));

  const commit = () => {
    if (draft === null) return;
    setDraft(null);
    const typed = parseTyped(draft);
    // Leaving the box untouched must not round a value that sits between steps
    if (typed === null || draft === show(value)) return;
    onChange(snapValue(typed / scale, { min, max, step: typedStep }));
  };

  const press = (next: number) => {
    setDraft(null);
    onChange(next);
  };

  return (
    <div className="stepper">
      <div className="stepper-label">
        <label htmlFor={id}>{label}</label>
        {mark}
      </div>
      {help && <div className="stepper-help">{help}</div>}
      <div className="stepper-row">
        <button
          type="button"
          className="btn stepper-btn"
          aria-label={`Decrease ${label}`}
          disabled={value <= min}
          onClick={() => press(stepValue(value, -1, range))}
        >
          <Minus size={18} />
        </button>
        <div className="stepper-field">
          <input
            id={id}
            className="input"
            type="text"
            inputMode="decimal"
            autoComplete="off"
            value={draft ?? show(value)}
            onFocus={(e) => e.target.select()}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={commit}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                commit();
              } else if (e.key === 'Escape') {
                setDraft(null);
              }
            }}
          />
          {suffix && <span aria-hidden="true">{suffix}</span>}
        </div>
        <button
          type="button"
          className="btn stepper-btn"
          aria-label={`Increase ${label}`}
          disabled={value >= max}
          onClick={() => press(stepValue(value, 1, range))}
        >
          <Plus size={18} />
        </button>
      </div>
      {picks && (
        <div className="stepper-picks" role="group" aria-label={`${label} quick choices`}>
          {picks.map((pick) => (
            <button
              key={pick}
              type="button"
              className={`btn ${tidyNumber(value) === pick ? 'btn-primary' : ''}`}
              aria-pressed={tidyNumber(value) === pick}
              onClick={() => press(pick)}
            >
              {show(pick)}
              {suffix}
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
