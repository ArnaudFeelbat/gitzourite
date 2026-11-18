/**
 * Navigation state asking the history to give the graph the keyboard when
 * it mounts: how a screen shown in its place (a working-copy diff) hands
 * the keyboard back, as the history's own diff does.
 */
const FOCUS_GRAPH_KEY = "gitzourite.focusGraph"

export const focusGraphState: Readonly<Record<string, true>> = {
  [FOCUS_GRAPH_KEY]: true,
}

/** Whether a location's state asks for the graph's focus. */
export function asksToFocusGraph(state: unknown): boolean {
  return (
    typeof state === "object" &&
    state !== null &&
    FOCUS_GRAPH_KEY in state &&
    state[FOCUS_GRAPH_KEY] === true
  )
}
