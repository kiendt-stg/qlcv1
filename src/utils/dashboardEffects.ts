import React from 'react';

const INTERACTIVE_SELECTOR =
  'button, a, input, select, textarea, label, [role="button"], [role="menuitem"], [data-no-bar-toggle="true"]';

export function handleDashBarPointerMove(_e: React.MouseEvent<HTMLElement>): void {
  // No-op: pointer-tracking spotlight effects removed for smoother rendering.
}

export function triggerDashBarClick(
  _e: React.MouseEvent<HTMLElement> | React.PointerEvent<HTMLElement>
): void {
  // No-op: click pulse effects removed for smoother interaction.
}

export const dashBarEventProps: Record<string, never> = {};

export function isBarBackgroundTarget(target: EventTarget | null, barEl: HTMLElement): boolean {
  if (!(target instanceof Element)) return false;
  const closestInteractive = target.closest(INTERACTIVE_SELECTOR);
  return !closestInteractive || closestInteractive === barEl;
}
