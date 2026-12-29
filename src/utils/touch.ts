/** True where there is no pointer to rest on something, so a tap has to do the looking. */
export const isTouch = (): boolean =>
  typeof window !== 'undefined' && Boolean(window.matchMedia?.('(hover: none)').matches);
