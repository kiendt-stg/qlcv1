import React from 'react';

const INTERACTIVE_SELECTOR =
  'button, a, input, select, textarea, label, [role="button"], [role="menuitem"], [data-no-bar-toggle="true"]';

const PULSE_BUTTON_SELECTOR = '.boat-nav-link, .boat-nav-link-header, .boat-rail-btn';

function applyPulseClass(el: HTMLElement, clientX: number, clientY: number): void {
  const rect = el.getBoundingClientRect();
  const hasPointer = clientX > 0 || clientY > 0;
  const x = hasPointer ? clientX - rect.left : rect.width * 0.5;
  const y = hasPointer ? clientY - rect.top : rect.height * 0.5;
  el.style.setProperty('--click-x', `${x.toFixed(1)}px`);
  el.style.setProperty('--click-y', `${y.toFixed(1)}px`);
  el.classList.remove('is-dash-clicked');
  window.requestAnimationFrame(() => {
    el.classList.add('is-dash-clicked');
  });
}

export function handleDashBarPointerMove(e: React.MouseEvent<HTMLElement>): void {
  const el = e.currentTarget;
  const rect = el.getBoundingClientRect();
  const x = e.clientX - rect.left;
  const y = e.clientY - rect.top;
  el.style.setProperty('--dash-x', `${x.toFixed(1)}px`);
  el.style.setProperty('--dash-y', `${y.toFixed(1)}px`);
}

export function triggerDashBarClick(
  e: React.MouseEvent<HTMLElement> | React.PointerEvent<HTMLElement>
): void {
  const bar = e.currentTarget;
  applyPulseClass(bar, e.clientX, e.clientY);

  if (e.target instanceof Element) {
    const childBtn = e.target.closest(PULSE_BUTTON_SELECTOR);
    if (childBtn instanceof HTMLElement && childBtn !== bar) {
      applyPulseClass(childBtn, e.clientX, e.clientY);
    }
  }
}

export const dashBarEventProps = {
  onMouseMove: handleDashBarPointerMove,
  onMouseDown: triggerDashBarClick,
};

export function isBarBackgroundTarget(target: EventTarget | null, barEl: HTMLElement): boolean {
  if (!(target instanceof Element)) return false;
  const closestInteractive = target.closest(INTERACTIVE_SELECTOR);
  return !closestInteractive || closestInteractive === barEl;
}
