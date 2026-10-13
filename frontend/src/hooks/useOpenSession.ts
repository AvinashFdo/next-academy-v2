import { useState } from 'react';

// Returns a number that goes up every time `open` flips from false to true.
// Use it as the `key` of a dialog's form so each opening starts with fresh
// state, even if the dialog's content stays mounted while it is closed.
// (State is adjusted during render, the pattern React documents for deriving
// state from props, so no effect is needed.)
export function useOpenSession(open: boolean): number {
  const [state, setState] = useState({ open, session: 0 });
  if (state.open !== open) {
    setState({ open, session: open ? state.session + 1 : state.session });
  }
  return state.session;
}
