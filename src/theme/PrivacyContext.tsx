import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';

export interface PrivacyContextValue {
  hideBalances: boolean;
  setHideBalances: (hidden: boolean) => void;
  toggleHideBalances: () => void;
}

const PrivacyContext = createContext<PrivacyContextValue | null>(null);

export function PrivacyProvider({
  children,
  initialHidden = false,
  onPersistHidden,
}: {
  children: ReactNode;
  initialHidden?: boolean;
  onPersistHidden?: (hidden: boolean) => void;
}) {
  const [hideBalances, setHideState] = useState(initialHidden);

  const setHideBalances = useCallback(
    (hidden: boolean) => {
      setHideState(hidden);
      onPersistHidden?.(hidden);
    },
    [onPersistHidden],
  );

  const toggleHideBalances = useCallback(() => {
    setHideState((prev) => {
      const next = !prev;
      onPersistHidden?.(next);
      return next;
    });
  }, [onPersistHidden]);

  const value = useMemo<PrivacyContextValue>(
    () => ({ hideBalances, setHideBalances, toggleHideBalances }),
    [hideBalances, setHideBalances, toggleHideBalances],
  );

  return <PrivacyContext.Provider value={value}>{children}</PrivacyContext.Provider>;
}

/** Optional-safe reader: defaults to unmasked if rendered outside `<PrivacyProvider>`. */
export function usePrivacy(): PrivacyContextValue {
  const ctx = useContext(PrivacyContext);
  if (!ctx) {
    return {
      hideBalances: false,
      setHideBalances: () => undefined,
      toggleHideBalances: () => undefined,
    };
  }
  return ctx;
}
