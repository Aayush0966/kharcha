import { createContext, useCallback, useContext, useEffect, useRef, type ComponentRef, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

/** Where the launch mark should settle, in the root view's coordinates. */
export interface LaunchRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface LaunchHandoff {
  /** Home's header logo is on screen here: the launch mark moves into it. */
  land: (rect: LaunchRect) => void;
  /** The first screen is not Home (setup, an error): the launch mark just fades. */
  release: () => void;
  /** False while the launch mark is still on screen; Home keeps its own logo hidden until then. */
  settled: boolean;
}

const noop: LaunchHandoff = { land: () => undefined, release: () => undefined, settled: true };

export const LaunchContext = createContext<LaunchHandoff>(noop);

/**
 * Wraps Home's header logo. Once laid out, it measures itself in the window
 * and hands the position to the launch overlay (later layouts do nothing),
 * and keeps the logo hidden until the launch mark has settled on it.
 */
export function LaunchTarget({ children }: { children: ReactNode }) {
  const { land, settled } = useContext(LaunchContext);
  const node = useRef<ComponentRef<typeof View>>(null);
  const onLayout = useCallback(() => {
    node.current?.measureInWindow((x, y, width, height) => {
      if (width > 0 && height > 0) land({ x, y, width, height });
    });
  }, [land]);
  return (
    <View ref={node} onLayout={onLayout} collapsable={false} style={settled ? null : styles.waiting} testID="launch-target">
      {children}
    </View>
  );
}

/** Rendered by first screens other than Home, so the launch mark does not wait for a logo that will not come. */
export function ReleaseLaunch() {
  const { release } = useContext(LaunchContext);
  useEffect(() => release(), [release]);
  return null;
}

const styles = StyleSheet.create({ waiting: { opacity: 0 } });
