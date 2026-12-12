import { useRef } from 'react';

/**
 * Returns the CSS class that slides new tab content in from the side of the tapped tab.
 * Direction is decided from each tab's position in `order`, so moving right slides in
 * from the right and moving left slides in from the left.
 */
export function useTabSlideClass<T extends string>(active: T, order: readonly T[]): string {
  const prevRef = useRef(active);
  const classRef = useRef('animate-fade');
  if (prevRef.current !== active) {
    const goingRight = order.indexOf(active) > order.indexOf(prevRef.current);
    classRef.current = goingRight ? 'animate-tab-right' : 'animate-tab-left';
    prevRef.current = active;
  }
  return classRef.current;
}
