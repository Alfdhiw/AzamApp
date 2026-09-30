import React, { createContext, useContext, useMemo } from 'react';
import { Gesture, GestureDetector, type GestureType } from 'react-native-gesture-handler';

type TabSwipeContextValue = {
  parentGesture: GestureType;
  enabled: boolean;
  markNestedGesture: () => void;
};

let parentTouchStartedAt = 0;
let nestedControlStartedAt = 0;

export function resetNestedTabSwipe() {
  parentTouchStartedAt = Date.now();
}

export function markNestedTabSwipe() {
  nestedControlStartedAt = Date.now();
}

export function wasNestedTabSwipeStarted() {
  // The nested native view may report its touch a frame before its parent.
  return nestedControlStartedAt >= parentTouchStartedAt - 32;
}

const TabSwipeContext = createContext<TabSwipeContextValue | null>(null);

export function TabSwipeProvider({ value, children }: React.PropsWithChildren<{ value: TabSwipeContextValue }>) {
  return <TabSwipeContext.Provider value={value}>{children}</TabSwipeContext.Provider>;
}

/** Keeps horizontal controls interactive while allowing the parent to handle swipes elsewhere. */
export function TabSwipeNativeControl({ children }: { children: React.ReactElement }) {
  const context = useContext(TabSwipeContext);
  const gesture = useMemo(() => {
    if (!context?.enabled) return null;
    return Gesture.Native()
      .simultaneousWithExternalGesture(context.parentGesture)
      .runOnJS(true)
      .onBegin(context.markNestedGesture);
  }, [context]);

  return gesture ? <GestureDetector gesture={gesture}>{children}</GestureDetector> : children;
}
