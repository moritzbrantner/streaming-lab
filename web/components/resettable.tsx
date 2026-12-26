"use client";

import { Button } from "@moritzbrantner/ui/components/stable/button";
import { Fragment, type ReactNode, createContext, useContext, useState } from "react";

const ResetContext = createContext({ resets: 0, reset: () => {} });

/** Holds one experiment. Its `ResetButton` starts it again with the settings it opened with. */
export function Resettable({ children }: { children: ReactNode }) {
  const [resets, setResets] = useState(0);
  return (
    <ResetContext value={{ resets, reset: () => setResets((count) => count + 1) }}>
      <Fragment key={resets}>{children}</Fragment>
    </ResetContext>
  );
}

export function ResetButton() {
  const { resets, reset } = useContext(ResetContext);
  return (
    // The button is new after a reset, so it takes back the focus it had.
    <Button variant="outline" className="min-h-10" autoFocus={resets > 0} onClick={reset}>
      Reset settings
    </Button>
  );
}
