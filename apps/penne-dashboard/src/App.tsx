import React, { useEffect, useState, useMemo, useRef } from 'react';
import { api, ApiEventListenerPayload, DEFAULT_PAGE_SIZE } from './services/api';
import { Transaction } from '@packages/types';
import { useDashboardData, QUERY_KEYS } from './hooks/useDashboardData';
import { queryClient } from './services/queryClient';

import { Header } from './components/Header';
import { HomePage } from './components/HomePage';
import { TransactionsPage } from './components/TransactionsPage';
import { BudgetPage } from './components/BudgetPage';
import { AccountView } from './components/AccountView';
import { InsightsPage } from './components/InsightsPage';
import { BottomTabBar, NavTab } from './components/BottomTabBar';
import { VaultLockScreen } from './components/VaultLockScreen';
import { WishlistModalItem } from './components/Modals';
import { ToastProvider, useToast } from './components/AlertBanner';

export interface ResourceLoadingStates {
  user: boolean;
  transactions: boolean;
  categories: boolean;
  envelopeGroups: boolean;
  envelopes: boolean;
  summary: boolean;
}

const EMPTY_WISHLIST_MAP = new Map<string, WishlistModalItem>();

function extractRowCursorFromTxns(txns: Transaction[]): number | null {
  if (!txns || txns.length === 0) return null;
  let minRow: number | null = null;
  for (const t of txns) {
    if (t.id && t.id.startsWith('sheet-row-')) {
      const rowNum = Number(t.id.replace('sheet-row-', ''));
      if (isFinite(rowNum) && rowNum >= 2) {
        if (minRow === null || rowNum < minRow) minRow = rowNum;
      }
    }
  }
  return minRow;
}

const AppInner: React.FC = () => {
  const { addToast } = useToast();

  const [isUnlocked, setIsUnlocked] = useState<boolean>(() => api.hasAccessKey());
  const [activeTab, setActiveTab] = useState<NavTab>('home');
  const [previousTab, setPreviousTab] = useState<NavTab>('home');
  const [isServerOffline, setIsServerOffline] = useState<boolean>(false);
  const [isLoadingMoreTxns, setIsLoadingMoreTxns] = useState<boolean>(false);
  const [nextCursor, setNextCursor] = useState<number | null>(null);
  const [hasMoreTxns, setHasMoreTxns] = useState<boolean>(false);
  const mainRef = useRef<HTMLElement | null>(null);

  const handleOpenProfile = () => {
    if (activeTab === 'account') {
      setActiveTab(previousTab !== 'account' ? previousTab : 'home');
    } else {
      setPreviousTab(activeTab);
      setActiveTab('account');
    }
  };

  // Single-user read-only data synced from Google Sheets via Apps Script v2 (cached + cursor paginated)
  const {
    user,
    transactions,
    dashboardSummary,
    categories,
    envelopes,
    envelopeGroups,
    isLoadingUser,
    isLoadingTransactions,
    isLoadingSummary,
    isLoadingCategories,
    isLoadingEnvelopes,
    isLoadingGroups,
    isFetching,
    isError,
    error,
    refetchAll,
  } = useDashboardData(isUnlocked);

  const handleUnlock = async (key: string) => {
    await api.unlockWithKey(key);
    setIsUnlocked(true);
    setIsServerOffline(false);
    addToast({
      type: 'success',
      statusCode: 'UNLOCKED',
      title: 'Vault Unlocked',
      message: 'Connected to your Google Sheets tracker',
    });
  };

  const handleLockVault = () => {
    api.lockVault();
    queryClient.clear();
    setIsUnlocked(false);
    setActiveTab('home');
    setIsServerOffline(false);
    setNextCursor(null);
    setHasMoreTxns(false);
    addToast({
      type: 'info',
      title: 'Vault Locked',
      message: 'Access key and cached data cleared from this device',
    });
  };

  // Sync cursor pagination state from API snapshot or hydrated localStorage rows
  useEffect(() => {
    const apiState = api.getPaginationState();
    if (apiState.nextCursor !== null || apiState.totalCount > 0) {
      setNextCursor(apiState.nextCursor);
      setHasMoreTxns(apiState.hasMore);
    } else if (transactions.length > 0) {
      const inferredCursor = extractRowCursorFromTxns(transactions);
      setNextCursor(inferredCursor && inferredCursor > 2 ? inferredCursor : null);
      setHasMoreTxns(Boolean(inferredCursor && inferredCursor > 2));
    }
  }, [transactions]);

  const handleLoadMoreTransactions = async () => {
    if (isLoadingMoreTxns || !hasMoreTxns) return;
    const cursorToUse = nextCursor ?? extractRowCursorFromTxns(transactions);
    if (!cursorToUse || cursorToUse <= 2) {
      setHasMoreTxns(false);
      return;
    }

    setIsLoadingMoreTxns(true);
    try {
      const page = await api.getTransactionsPage(DEFAULT_PAGE_SIZE, cursorToUse);
      if (page.transactions.length > 0) {
        queryClient.setQueryData<Transaction[]>(QUERY_KEYS.transactions, (prev = []) => {
          const existingIds = new Set(prev.map((t) => t.id));
          const uniqueMore = page.transactions.filter((t) => !existingIds.has(t.id));
          return [...prev, ...uniqueMore];
        });
      }
      setNextCursor(page.nextCursor);
      setHasMoreTxns(page.hasMore);
    } catch (err) {
      console.warn('[Penne App] Load more transactions failed', err);
    } finally {
      setIsLoadingMoreTxns(false);
    }
  };

  const loadingState: ResourceLoadingStates = useMemo(() => ({
    user: isLoadingUser,
    transactions: isLoadingTransactions,
    categories: isLoadingCategories,
    envelopeGroups: isLoadingGroups,
    envelopes: isLoadingEnvelopes,
    summary: isLoadingSummary,
  }), [isLoadingUser, isLoadingTransactions, isLoadingCategories, isLoadingGroups, isLoadingEnvelopes, isLoadingSummary]);

  const isLoadingAny = useMemo(() => Object.values(loadingState).some(Boolean), [loadingState]);

  // Automatically scroll to top when switching tabs
  useEffect(() => {
    const scrollToTop = () => {
      window.scrollTo({ top: 0, left: 0, behavior: 'instant' as ScrollBehavior });
      if (document.documentElement) document.documentElement.scrollTop = 0;
      if (document.body) document.body.scrollTop = 0;
      const root = document.getElementById('root');
      if (root) root.scrollTop = 0;
      if (mainRef.current) mainRef.current.scrollTop = 0;
    };

    scrollToTop();
    const rafId = requestAnimationFrame(scrollToTop);
    return () => cancelAnimationFrame(rafId);
  }, [activeTab]);

  // Subscribe to API status notifications
  useEffect(() => {
    const unsubscribe = api.onApiResult((event: ApiEventListenerPayload) => {
      addToast({
        type: event.type,
        statusCode: event.statusCode,
        title: event.title,
        message: event.message,
        method: event.method,
        endpoint: event.endpoint,
        duration: 2500,
      });
    });

    return () => {
      unsubscribe();
    };
  }, [addToast]);

  // Track Sheets connectivity & auto-lock if key becomes unauthorized
  useEffect(() => {
    if (isError && error && api.isUnauthorizedError(error)) {
      handleLockVault();
      return;
    }
    setIsServerOffline(Boolean(isError));
  }, [isError, error]);

  const handleRefreshData = async () => {
    setIsServerOffline(false);
    try {
      await refetchAll();
    } catch (err: any) {
      if (api.isUnauthorizedError(err)) {
        handleLockVault();
      } else {
        setIsServerOffline(true);
      }
    }
  };

  if (!isUnlocked) {
    return <VaultLockScreen onUnlock={handleUnlock} />;
  }

  return (
    <div className="min-h-screen min-h-[100dvh] flex flex-col bg-[#1A1735] text-[#F5F3FF] w-full max-w-full overflow-x-hidden">
      {/* Top Header */}
      <Header
        user={user}
        sheetUrl={api.getSheetUrl()}
        onRefresh={handleRefreshData}
        isLoadingUser={loadingState.user}
        isLoadingAny={isLoadingAny}
        isFetching={isFetching}
        isProfileActive={activeTab === 'account'}
        onOpenProfile={handleOpenProfile}
      />

      {/* Dynamic Tab Contents */}
      <main ref={mainRef} className="flex-1 w-full max-w-full overflow-x-hidden">
        {activeTab === 'home' && (
          <HomePage
            transactions={transactions}
            envelopes={envelopes}
            envelopeGroups={envelopeGroups}
            categories={categories}
            wishlistItemsMap={EMPTY_WISHLIST_MAP}
            dashboardSummary={dashboardSummary}
            isServerOffline={isServerOffline}
            isMockMode={false}
            onRetryConnection={handleRefreshData}
            onNavigateToTransactions={() => setActiveTab('transactions')}
            isLoadingTransactions={loadingState.transactions}
            isLoadingEnvelopes={loadingState.envelopes}
            isLoadingSummary={loadingState.summary}
          />
        )}

        {activeTab === 'transactions' && (
          <TransactionsPage
            transactions={transactions}
            envelopeGroups={envelopeGroups}
            envelopes={envelopes}
            categories={categories}
            wishlistItemsMap={EMPTY_WISHLIST_MAP}
            isServerOffline={isServerOffline}
            isMockMode={false}
            onRetryConnection={handleRefreshData}
            onLoadMore={handleLoadMoreTransactions}
            hasMore={hasMoreTxns}
            isLoadingMore={isLoadingMoreTxns}
            isLoadingTransactions={loadingState.transactions}
          />
        )}

        {activeTab === 'budget' && (
          <BudgetPage
            categories={categories}
            transactions={transactions}
            dashboardSummary={dashboardSummary}
            envelopeGroups={envelopeGroups}
            envelopes={envelopes}
            isServerOffline={isServerOffline}
            isMockMode={false}
            onRetryConnection={handleRefreshData}
            isLoadingCategories={loadingState.categories}
            isLoadingTransactions={loadingState.transactions}
            isLoadingEnvelopes={loadingState.envelopes}
          />
        )}

        {activeTab === 'account' && (
          <AccountView
            user={user}
            transactions={transactions}
            dashboardSummary={dashboardSummary}
            sheetUrl={api.getSheetUrl()}
            spreadsheetName={api.getSpreadsheetName()}
            onLockVault={handleLockVault}
            isLoadingUser={loadingState.user}
            isLoadingTransactions={loadingState.transactions}
            isLoadingSummary={loadingState.summary}
            onBack={() => setActiveTab(previousTab !== 'account' ? previousTab : 'home')}
          />
        )}

        {activeTab === 'insights' && (
          <InsightsPage
            transactions={transactions}
          />
        )}
      </main>

      {/* Mobile Fixed Bottom Navigation Bar (Read-only, no FAB) */}
      <BottomTabBar
        activeTab={activeTab}
        onTabChange={(tab) => {
          setPreviousTab(tab);
          setActiveTab(tab);
        }}
      />
    </div>
  );
};

export const App: React.FC = () => {
  return (
    <ToastProvider>
      <AppInner />
    </ToastProvider>
  );
};

export default App;
