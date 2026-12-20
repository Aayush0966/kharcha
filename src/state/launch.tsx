import { createContext, useContext, useEffect } from 'react';

export const LaunchContext = createContext<() => void>(() => undefined);

/** Mounted with the first usable screen, including setup and error screens. */
export function ReleaseLaunch() {
  const release = useContext(LaunchContext);
  useEffect(() => { release(); }, [release]);
  return null;
}
