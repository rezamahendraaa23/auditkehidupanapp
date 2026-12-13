/**
 * One shared animation loop for every rolling amount on screen.
 * Each job writes straight into its existing text node (nodeValue), so hundreds of
 * amounts can count up together without a single React re-render per frame.
 * Writing nodeValue (not textContent) keeps the text node React owns, so later
 * React updates still land on the same node.
 */
interface TickerJob {
  node: Text;
  from: number;
  to: number;
  start: number;
  duration: number;
  format: (value: number) => string;
}

const jobs = new Map<Text, TickerJob>();
let rafId = 0;

function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}

function tick(now: number): void {
  for (const [node, job] of jobs) {
    if (!node.isConnected) {
      jobs.delete(node);
      continue;
    }
    const t = Math.min(1, (now - job.start) / job.duration);
    node.nodeValue = job.format(Math.round(job.from + (job.to - job.from) * easeOutCubic(t)));
    if (t >= 1) jobs.delete(node);
  }
  rafId = jobs.size > 0 ? requestAnimationFrame(tick) : 0;
}

export function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

/** Roll a text node from `from` to `to`; replaces any roll already running on it */
export function rollAmount(
  node: Text,
  from: number,
  to: number,
  format: (value: number) => string,
  duration = 650
): void {
  if (from === to) {
    jobs.delete(node);
    node.nodeValue = format(to);
    return;
  }
  jobs.set(node, { node, from, to, start: performance.now(), duration, format });
  node.nodeValue = format(from);
  if (!rafId) rafId = requestAnimationFrame(tick);
}

/** Stop a roll and leave the node at its final text */
export function stopRoll(node: Text, finalText: string): void {
  if (jobs.delete(node)) node.nodeValue = finalText;
}

/** Only amounts the user can see right now are worth animating */
export function isInViewport(el: Element): boolean {
  const r = el.getBoundingClientRect();
  return r.bottom > 0 && r.top < window.innerHeight && r.width > 0;
}
