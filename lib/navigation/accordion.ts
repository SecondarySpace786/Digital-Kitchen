/** One value for the whole sidebar, so two groups can never be open together. */
export interface AccordionState {
  expandedGroup: string | null;
  /** The sidebar destination the state last followed. */
  destination: string | null;
}

/** Opens a group and closes any other; an open group closes. */
export const toggleGroup = (state: AccordionState, group: string): AccordionState => ({
  ...state,
  expandedGroup: state.expandedGroup === group ? null : group,
});

/**
 * Opens the destination's group, but only when the destination changed. Re-renders and
 * live data return the same object, so a group closed by hand stays closed.
 */
export function followDestination(
  state: AccordionState,
  destination: string | null,
  group: string | null
): AccordionState {
  if (state.destination === destination) return state;
  return { destination, expandedGroup: group ?? state.expandedGroup };
}
