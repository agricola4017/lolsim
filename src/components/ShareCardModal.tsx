import React, { useMemo, useState } from 'react';
import { Copy, Download, Share2, X } from 'lucide-react';
import { LeagueState } from '../types';
import { exportPngFile, exportTextFile } from '../utils/exportFile';
import {
  buildDynastyCardSvg,
  buildPlayerCardSvg,
  buildWorldsChampionCardSvg,
  svgToPngBlob,
} from '../utils/shareCards';

export type ShareCardSpec =
  | { kind: 'dynasty'; tid: number }
  | { kind: 'player'; pid: number }
  | { kind: 'worlds' };

export const ShareCardModal: React.FC<{
  state: LeagueState;
  card: ShareCardSpec;
  onClose: () => void;
}> = ({ state, card, onClose }) => {
  const [status, setStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const artifact = useMemo(() => {
    if (card.kind === 'dynasty') return buildDynastyCardSvg(state, card.tid);
    if (card.kind === 'player') return buildPlayerCardSvg(state, card.pid);
    return buildWorldsChampionCardSvg(state);
  }, [state, card]);

  if (!artifact) return null;

  const canCopyPng =
    typeof navigator !== 'undefined' &&
    Boolean(navigator.clipboard?.write) &&
    typeof ClipboardItem !== 'undefined';

  const handleSharePng = async () => {
    setBusy(true);
    setStatus(null);
    try {
      const png = await svgToPngBlob(artifact.svg);
      const res = await exportPngFile(artifact.filename, png, {
        title: artifact.title,
        text: artifact.summary,
      });
      if (res === 'downloaded') setStatus('Saved PNG image.');
      else if (res === 'shared') setStatus('Shared poster image.');
    } catch (err) {
      setStatus(err instanceof Error ? err.message : 'Could not export image.');
    } finally {
      setBusy(false);
    }
  };

  const handleCopyPng = async () => {
    setBusy(true);
    setStatus(null);
    try {
      const png = await svgToPngBlob(artifact.svg);
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': png.blob })]);
      setStatus('Copied PNG to clipboard.');
    } catch (err) {
      setStatus(err instanceof Error ? err.message : 'Could not copy image.');
    } finally {
      setBusy(false);
    }
  };

  const handleDownloadSvg = async () => {
    setBusy(true);
    setStatus(null);
    try {
      await exportTextFile(
        artifact.filename.replace(/\.png$/, '.svg'),
        artifact.svg,
        'image/svg+xml'
      );
      setStatus('Saved SVG file.');
    } catch (err) {
      setStatus(err instanceof Error ? err.message : 'Could not export SVG.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="lolsim-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={artifact.title}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') onClose();
      }}
    >
      <div className="lolsim-modal-card" style={{ padding: 16, maxWidth: 460, overflowY: 'auto' }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'flex-start',
            justifyContent: 'space-between',
            gap: 8,
            marginBottom: 10,
          }}
        >
          <strong style={{ fontSize: 15, minWidth: 0, lineHeight: 1.3 }}>{artifact.title}</strong>
          <button
            type="button"
            className="btn btn-sm"
            aria-label="Close"
            onClick={onClose}
            style={{
              flexShrink: 0,
              minWidth: 36,
              minHeight: 36,
              padding: 0,
              justifyContent: 'center',
            }}
          >
            <X size={16} />
          </button>
        </div>

        <div
          className="share-preview"
          dangerouslySetInnerHTML={{ __html: artifact.svg }}
        />

        {status && (
          <p className="preview-sub" style={{ margin: '8px 0 0', textAlign: 'center' }}>
            {status}
          </p>
        )}

        <div className="row-wrap" style={{ gap: 8, marginTop: 12 }}>
          <button
            type="button"
            className="btn btn-primary"
            style={{ flex: '1 1 100%', minHeight: 44, justifyContent: 'center' }}
            disabled={busy}
            onClick={handleSharePng}
          >
            <Share2 size={14} />
            Share / Save PNG
          </button>
          {canCopyPng && (
            <button
              type="button"
              className="btn"
              style={{ flex: '1 1 0', minHeight: 44, justifyContent: 'center' }}
              disabled={busy}
              onClick={handleCopyPng}
            >
              <Copy size={14} />
              Copy
            </button>
          )}
          <button
            type="button"
            className="btn"
            style={{ flex: '1 1 0', minHeight: 44, justifyContent: 'center' }}
            disabled={busy}
            onClick={handleDownloadSvg}
          >
            <Download size={14} />
            SVG
          </button>
        </div>
      </div>
    </div>
  );
};
