import React, { useEffect, useState, useMemo, useRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  api,
  ApiEventListenerPayload,
  DEFAULT_PAGE_SIZE,
  wishlistApi,
  WishlistForecastSummary,
} from './services/api';
import { Transaction, ActiveCategory, EnvelopeGroup, Envelope } from '@packages/types';
import { useDashboardData, QUERY_KEYS } from './hooks/useDashboardData';
import { queryClient } from './services/queryClient';

import { Header } from './components/Header';
import { HomePage } from './components/HomePage';
import { TransactionsPage } from './components/TransactionsPage';
import { BudgetPage } from './components/BudgetPage';
import { AccountView } from './components/AccountView';
import { WishlistPage } from './components/WishlistPage';
import { SavingsView } from './components/SavingsView';
import { InsightsPage } from './components/InsightsPage';
import { BottomTabBar, NavTab } from './components/BottomTabBar';
import { VaultLockScreen } from './components/VaultLockScreen';
import { PageTagHeader } from './components/PageTagHeader';
import { PiggyBank, ShoppingBag } from 'lucide-react';
import {
  NewTxnModal,
  NewCategoryModal,
  EditTxnModal,
  EditCategoryModal,
  EditGroupModal,
  WishlistTxnModal,
  WishlistModalItem,
} from './components/Modals';
import { ToastProvider, useToast } from './components/AlertBanner';

export interface ResourceLoadingStates {
  user: boolean;
  transactions: boolean;
  categories: boolean;
  envelopeGroups: boolean;
  envelopes: boolean;
  summary: boolean;
}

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
  const [vaultSubTab, setVaultSubTab] = useState<'savings' | 'wishlist'>('savings');
  const [previousTab, setPreviousTab] = useState<NavTab>('home');
  const [isServerOffline, setIsServerOffline] = useState<boolean>(false);
  const [isLoadingMoreTxns, setIsLoadingMoreTxns] = useState<boolean>(false);
  const [nextCursor, setNextCursor] = useState<number | null>(null);
  const [hasMoreTxns, setHasMoreTxns] = useState<boolean>(false);
  const mainRef = useRef<HTMLElement | null>(null);

  // Modal State
  const [isTxnModalOpen, setIsTxnModalOpen] = useState(false);
  const [isCategoryModalOpen, setIsCategoryModalOpen] = useState(false);
  const [selectedTxnForEdit, setSelectedTxnForEdit] = useState<Transaction | null>(null);
  const [isEditTxnModalOpen, setIsEditTxnModalOpen] = useState(false);
  const [selectedEnvelopeForEdit, setSelectedEnvelopeForEdit] = useState<Envelope | null>(null);
  const [isEditCategoryModalOpen, setIsEditCategoryModalOpen] = useState(false);
  const [selectedGroupForEdit, setSelectedGroupForEdit] = useState<EnvelopeGroup | null>(null);
  const [isEditGroupModalOpen, setIsEditGroupModalOpen] = useState(false);

  const handleOpenProfile = () => {
    if (activeTab === 'account') {
      setActiveTab(previousTab !== 'account' ? previousTab : 'home');
    } else {
      setPreviousTab(activeTab);
      setActiveTab('account');
    }
  };

  // Single-user 2-way synced data from Google Sheets via Apps Script v3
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
    dailyAllowance,
    isLoadingDailyAllowance,
    dailyMicroSave,
    savingsSummary,
    isLoadingSavings,
    isFetching,
    isError,
    error,
    refetchAll,
    createTxnMutation,
  } = useDashboardData(isUnlocked);

  // Wishlist forecast query for mapping wishlist allocations in ledger & modals
  const { data: wishlistForecast } = useQuery<WishlistForecastSummary>({
    queryKey: QUERY_KEYS.wishlist,
    queryFn: () => wishlistApi.getWishlists(),
    enabled: isUnlocked,
    staleTime: 1000 * 60 * 5,
    refetchOnWindowFocus: false,
  });

  const wishlistItemsMap = useMemo(() => {
    const map = new Map<string, WishlistModalItem>();
    if (wishlistForecast?.items) {
      wishlistForecast.items.forEach((item) => {
        map.set(item.item_id, {
          id: item.item_id,
          title: item.item_title,
          target_amount_e5: item.target_amount_e5,
          saved_amount_e5: item.saved_amount_e5,
          status: item.remaining_amount_e5 <= 0 ? 'fulfilled' : 'active',
        });
      });
    }
    return map;
  }, [wishlistForecast]);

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

  const refreshSummarySilent = () => {
    queryClient.invalidateQueries({ queryKey: QUERY_KEYS.dashboardSummary });
    queryClient.invalidateQueries({ queryKey: QUERY_KEYS.dailyAllowance });
    queryClient.invalidateQueries({ queryKey: QUERY_KEYS.dailyMicroSave });
  };

  const refreshTransactionsSilent = () => {
    queryClient.invalidateQueries({ queryKey: QUERY_KEYS.transactions });
  };

  const refreshCategoriesSilent = () => {
    queryClient.invalidateQueries({ queryKey: QUERY_KEYS.categories });
    queryClient.invalidateQueries({ queryKey: QUERY_KEYS.envelopes });
    queryClient.invalidateQueries({ queryKey: QUERY_KEYS.envelopeGroups });
  };

  // --- TRANSACTION CRUD HANDLERS ---

  const handleCreateTxn = async (
    amountE5: number,
    txnType: string,
    bankName: string,
    envelopeId?: string | null,
    createdAt?: string
  ) => {
    try {
      await createTxnMutation.mutateAsync({
        amountE5,
        txnType,
        paymentMethod: bankName,
        envelopeId,
        createdAt,
      });
    } catch (err: any) {
      addToast({
        type: 'error',
        statusCode: err.status || 'ERROR',
        title: 'Transaction Failed',
        message: err.message || 'Failed to create transaction',
      });
    }
  };

  const handleSelectTxnForEdit = (txn: Transaction) => {
    setSelectedTxnForEdit(txn);
    setIsEditTxnModalOpen(true);
  };

  const handleUpdateTxn = async (
    txnId: string,
    amountE5: number,
    txnType: string,
    bankName: string,
    envelopeId?: string | null,
    description?: string,
    wishlistItemId?: string | null
  ) => {
    const prevTxns = queryClient.getQueryData<Transaction[]>(QUERY_KEYS.transactions) || [];
    const existingTxn = prevTxns.find((t) => t.id === txnId);
    const cachedEnvelopes = queryClient.getQueryData<Envelope[]>(QUERY_KEYS.envelopes) || [];
    const systemEnv = cachedEnvelopes.find((e) => e && (e.is_system || e.name?.toLowerCase() === 'uncategorized'));
    const resolvedEnvId = envelopeId || systemEnv?.id || null;

    const optimisticTxn: Transaction = {
      ...(existingTxn || {
        id: txnId,
        user_id: api.getUserUUID(),
        country_iso2: 'IN',
        created_at: new Date().toISOString(),
      }),
      amount_e5: Math.round(amountE5),
      txn_type: txnType,
      payment_method: bankName,
      envelope_id: resolvedEnvId,
      description: description !== undefined ? description : existingTxn?.description,
      wishlist_item_id: wishlistItemId !== undefined ? wishlistItemId || undefined : existingTxn?.wishlist_item_id,
    };

    queryClient.setQueryData<Transaction[]>(QUERY_KEYS.transactions, (prev = []) =>
      prev.map((t) => (t.id === txnId ? optimisticTxn : t))
    );

    try {
      const updatedTxn = await api.updateTransaction(
        txnId,
        amountE5,
        txnType,
        bankName,
        envelopeId,
        existingTxn?.created_at,
        description !== undefined ? description : existingTxn?.description,
        wishlistItemId !== undefined ? wishlistItemId : existingTxn?.wishlist_item_id
      );
      queryClient.setQueryData<Transaction[]>(QUERY_KEYS.transactions, (prev = []) =>
        prev.map((t) => (t.id === txnId ? updatedTxn : t))
      );
      refreshSummarySilent();
      refreshTransactionsSilent();
      refreshCategoriesSilent();
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.wishlist });
    } catch (err: any) {
      queryClient.setQueryData(QUERY_KEYS.transactions, prevTxns);
      addToast({
        type: 'error',
        statusCode: err.status || 'ERROR',
        title: 'Update Failed',
        message: err.message || 'Failed to update transaction',
      });
    }
  };

  const handleDeleteTxn = async (txnId: string) => {
    try {
      await api.deleteTransaction(txnId);
      queryClient.setQueryData<Transaction[]>(QUERY_KEYS.transactions, (prev = []) =>
        prev.filter((t) => t.id !== txnId)
      );
      refreshSummarySilent();
      refreshTransactionsSilent();
      refreshCategoriesSilent();
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.wishlist });
    } catch (err: any) {
      addToast({
        type: 'error',
        statusCode: err.status || 'ERROR',
        title: 'Deletion Failed',
        message: err.message || 'Failed to delete transaction',
      });
    }
  };

  // --- CATEGORY / ENVELOPE / GROUP CRUD HANDLERS ---

  const handleCreateCategory = async (
    groupId: string | null,
    newGroupName: string | null,
    categoryName: string,
    targetAmountE5: number,
    cadence: string
  ) => {
    try {
      let targetGroupId = groupId;
      if (!targetGroupId && newGroupName) {
        const createdGroup = await api.createEnvelopeGroup(newGroupName);
        targetGroupId = createdGroup.id;
        queryClient.setQueryData<EnvelopeGroup[]>(QUERY_KEYS.envelopeGroups, (prev = []) => [
          ...prev.filter((g) => g.id !== createdGroup.id),
          createdGroup,
        ]);
      }

      if (!targetGroupId) {
        addToast({
          type: 'warning',
          title: 'Missing Group',
          message: 'Please select or enter a valid Envelope Group',
        });
        return;
      }

      const { envelope } = await api.createCategory(targetGroupId, categoryName, targetAmountE5, cadence);

      if (envelope && envelope.id) {
        queryClient.setQueryData<Envelope[]>(QUERY_KEYS.envelopes, (prev = []) => [
          ...prev.filter((e) => e.id !== envelope.id),
          envelope,
        ]);
        queryClient.setQueryData<ActiveCategory[]>(QUERY_KEYS.categories, (prev = []) => [
          ...prev.filter((c) => c.envelope_id !== envelope.id),
          {
            name: envelope.name || categoryName,
            allocated_amount_e5: targetAmountE5,
            spent_amount_e5: 0,
            is_system: false,
            currency: envelope.country_iso2 || 'IN',
            cadence: envelope.cadence || cadence,
            envelope_id: envelope.id,
          },
        ]);
      }

      refreshCategoriesSilent();
      refreshTransactionsSilent();
      refreshSummarySilent();
    } catch (err: any) {
      addToast({
        type: 'error',
        statusCode: err.status || 'ERROR',
        title: 'Category Creation Failed',
        message: err.message || 'Failed to create budget category',
      });
    }
  };

  const handleSelectEnvelopeForEdit = (env: Envelope) => {
    setSelectedEnvelopeForEdit(env);
    setIsEditCategoryModalOpen(true);
  };

  const handleSelectGroupForEdit = (group: EnvelopeGroup) => {
    setSelectedGroupForEdit(group);
    setIsEditGroupModalOpen(true);
  };

  const handleUpdateCategory = async (
    id: string,
    name: string,
    targetAmountE5: number,
    cadence: string,
    envelopeGroupId?: string
  ) => {
    try {
      const updatedEnv = await api.updateEnvelope(id, name, targetAmountE5, cadence, envelopeGroupId);
      queryClient.setQueryData<Envelope[]>(QUERY_KEYS.envelopes, (prev = []) =>
        prev.map((e) => (e.id === id ? updatedEnv : e))
      );
      queryClient.setQueryData<ActiveCategory[]>(QUERY_KEYS.categories, (prev = []) =>
        prev.map((c) =>
          c.envelope_id === id
            ? { ...c, name, allocated_amount_e5: targetAmountE5, cadence }
            : c
        )
      );
      refreshCategoriesSilent();
      refreshSummarySilent();
      refreshTransactionsSilent();
    } catch (err: any) {
      addToast({
        type: 'error',
        statusCode: err.status || 'ERROR',
        title: 'Update Failed',
        message: err.message || 'Failed to update category',
      });
    }
  };

  const handleDeleteCategory = async (id: string) => {
    try {
      await api.deleteEnvelope(id);
      queryClient.setQueryData<Envelope[]>(QUERY_KEYS.envelopes, (prev = []) =>
        prev.filter((e) => e.id !== id)
      );
      queryClient.setQueryData<ActiveCategory[]>(QUERY_KEYS.categories, (prev = []) =>
        prev.filter((c) => c.envelope_id !== id)
      );
      refreshCategoriesSilent();
      refreshSummarySilent();
      refreshTransactionsSilent();
    } catch (err: any) {
      addToast({
        type: 'error',
        statusCode: err.status || 'ERROR',
        title: 'Deletion Failed',
        message: err.message || 'Failed to delete category',
      });
    }
  };

  const handleUpdateGroup = async (id: string, name: string) => {
    try {
      const updatedGroup = await api.updateEnvelopeGroup(id, name);
      queryClient.setQueryData<EnvelopeGroup[]>(QUERY_KEYS.envelopeGroups, (prev = []) =>
        prev.map((g) => (g.id === id ? updatedGroup : g))
      );
      refreshCategoriesSilent();
    } catch (err: any) {
      addToast({
        type: 'error',
        statusCode: err.status || 'ERROR',
        title: 'Update Failed',
        message: err.message || 'Failed to update group',
      });
    }
  };

  const handleDeleteGroup = async (id: string) => {
    try {
      await api.deleteEnvelopeGroup(id);
      queryClient.setQueryData<EnvelopeGroup[]>(QUERY_KEYS.envelopeGroups, (prev = []) =>
        prev.filter((g) => g.id !== id)
      );
      refreshCategoriesSilent();
    } catch (err: any) {
      addToast({
        type: 'error',
        statusCode: err.status || 'ERROR',
        title: 'Deletion Failed',
        message: err.message || 'Failed to delete group',
      });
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

  useEffect(() => {
    const unsubscribe = api.onApiResult((event: ApiEventListenerPayload) => {
      addToast({
        type: event.type,
        statusCode: event.statusCode,
        title: event.title,
        message: event.message,
        method: event.method,
        endpoint: event.endpoint,
        duration: 2000,
      });
    });

    return () => {
      unsubscribe();
    };
  }, [addToast]);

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

  const desktopNav: { id: NavTab; label: string; short: string }[] = [
    { id: 'home', label: 'Overview', short: '01' },
    { id: 'transactions', label: 'Transactions', short: '02' },
    { id: 'budget', label: 'Budgets', short: '03' },
    { id: 'wishlist', label: 'Savings & goals', short: '04' },
    { id: 'insights', label: 'Insights', short: '05' },
  ];

  return (
    <div className="min-h-screen min-h-[100dvh] flex flex-col bg-[#1A1735] text-[#F5F3FF] w-full max-w-full overflow-x-clip penne-shell">
      <div className="desktop-layout">
        <aside className="desktop-sidebar">
          <div className="sidebar-brand"><span className="brand-mark">p.</span><span>penne<small>PERSONAL FINANCE</small></span></div>
          <div className="sidebar-section-label">WORKSPACE</div>
          <nav className="sidebar-nav" aria-label="Main navigation">
            {desktopNav.map((item) => (
              <button key={item.id} className={`sidebar-nav-item ${activeTab === item.id ? 'active' : ''}`} onClick={() => { setPreviousTab(item.id); setActiveTab(item.id); }}>
                <span className="nav-index">{item.short}</span><span>{item.label}</span>{activeTab === item.id && <span className="nav-current" />}
              </button>
            ))}
          </nav>
          <div className="sidebar-spacer" />
          <div className="sidebar-private"><span className="private-mark">✳</span><span><b>Your money, your data.</b><small>Private by design. Synced to your sheet.</small></span></div>
          <button className={`sidebar-account ${activeTab === 'account' ? 'active' : ''}`} onClick={handleOpenProfile}><span className="account-avatar">{(user?.name || 'B').slice(0,1).toUpperCase()}</span><span><b>{user?.name || 'Account'}</b><small>Settings & vault access</small></span><span className="account-arrow">↗</span></button>
        </aside>
        <div className="desktop-main">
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
      <main ref={mainRef} className="flex-1 w-full max-w-full overflow-x-clip">
        {activeTab === 'home' && (
          <HomePage
            transactions={transactions}
            envelopes={envelopes}
            envelopeGroups={envelopeGroups}
            categories={categories}
            wishlistItemsMap={wishlistItemsMap}
            wishlistForecast={wishlistForecast}
            dashboardSummary={dashboardSummary}
            dailyAllowance={dailyAllowance}
            dailyMicroSave={dailyMicroSave}
            savingsSummary={savingsSummary}
            isLoadingDailyAllowance={isLoadingDailyAllowance}
            isServerOffline={isServerOffline}
            isMockMode={false}
            onRetryConnection={handleRefreshData}
            onOpenNewTxnModal={() => setIsTxnModalOpen(true)}
            onOpenNewCategoryModal={() => setIsCategoryModalOpen(true)}
            onSelectTxnForEdit={handleSelectTxnForEdit}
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
            wishlistItemsMap={wishlistItemsMap}
            isServerOffline={isServerOffline}
            isMockMode={false}
            onRetryConnection={handleRefreshData}
            onOpenNewTxnModal={() => setIsTxnModalOpen(true)}
            onSelectTxnForEdit={handleSelectTxnForEdit}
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
            onOpenNewTxnModal={() => setIsTxnModalOpen(true)}
            onOpenNewCategoryModal={() => setIsCategoryModalOpen(true)}
            onSelectTxnForEdit={handleSelectTxnForEdit}
            onSelectEnvelopeForEdit={handleSelectEnvelopeForEdit}
            onSelectGroupForEdit={handleSelectGroupForEdit}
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

        {activeTab === 'wishlist' && (
          <div className="w-full max-w-md mx-auto px-4 py-3 space-y-4 pb-32 overflow-x-clip animate-fadeIn">
            <PageTagHeader
              title={vaultSubTab === 'savings' ? 'Savings Vaults' : 'Wishlist & Goals'}
              dotColor={vaultSubTab === 'savings' ? '#A8E6CF' : '#C8B6FF'}
              badgeText={
                vaultSubTab === 'savings'
                  ? `${savingsSummary?.pots?.length || 0} Vault${(savingsSummary?.pots?.length || 0) === 1 ? '' : 's'}`
                  : `${wishlistForecast?.items?.length || 0} Goals`
              }
            />

            {/* Segmented Toggle: Savings Vaults | Wishlist */}
            <div className="flex items-center p-1 rounded-2xl bg-[#14122B]/90 border border-white/10 shadow-inner">
              <button
                type="button"
                onClick={() => setVaultSubTab('savings')}
                className={`flex-1 py-2 px-3 rounded-xl font-bold text-xs flex items-center justify-center gap-2 transition-all duration-200 cursor-pointer ${
                  vaultSubTab === 'savings'
                    ? 'bg-gradient-to-r from-[#2A2454] to-[#1E1A3D] text-white shadow-md border border-white/15'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <PiggyBank className="w-3.5 h-3.5 text-[#A8E6CF]" />
                <span>Savings</span>
              </button>
              <button
                type="button"
                onClick={() => setVaultSubTab('wishlist')}
                className={`flex-1 py-2 px-3 rounded-xl font-bold text-xs flex items-center justify-center gap-2 transition-all duration-200 cursor-pointer ${
                  vaultSubTab === 'wishlist'
                    ? 'bg-gradient-to-r from-[#2A2454] to-[#1E1A3D] text-white shadow-md border border-white/15'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <ShoppingBag className="w-3.5 h-3.5 text-[#C8B6FF]" />
                <span>Wishlist</span>
              </button>
            </div>

            {vaultSubTab === 'savings' ? (
              <SavingsView
                savingsSummary={savingsSummary}
                microSave={dailyMicroSave}
                isLoading={isLoadingSavings}
              />
            ) : (
              <WishlistPage embedded />
            )}
          </div>
        )}

        {activeTab === 'insights' && (
          <InsightsPage
            transactions={transactions}
            onOpenNewTxnModal={() => setIsTxnModalOpen(true)}
          />
        )}
      </main>

        </div>
      </div>

      {/* Mobile Fixed Bottom Navigation Bar + FAB */}
      <BottomTabBar
        activeTab={activeTab}
        onTabChange={(tab) => {
          setPreviousTab(tab);
          setActiveTab(tab);
          window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
        }}
        onOpenNewTxnModal={() => setIsTxnModalOpen(true)}
      />

      {/* New Transaction Modal */}
      <NewTxnModal
        isOpen={isTxnModalOpen}
        onClose={() => setIsTxnModalOpen(false)}
        envelopes={envelopes}
        groups={envelopeGroups}
        onSubmit={handleCreateTxn}
      />

      {/* Edit Transaction Modal / Wishlist Transaction Modal */}
      {selectedTxnForEdit && (
        selectedTxnForEdit.wishlist_item_id ||
        (selectedTxnForEdit.description && selectedTxnForEdit.description.toLowerCase().startsWith('wishlist'))
      ) ? (
        <WishlistTxnModal
          isOpen={isEditTxnModalOpen}
          onClose={() => {
            setIsEditTxnModalOpen(false);
            setSelectedTxnForEdit(null);
          }}
          transaction={selectedTxnForEdit}
          wishlistItem={
            selectedTxnForEdit?.wishlist_item_id
              ? wishlistItemsMap.get(selectedTxnForEdit.wishlist_item_id)
              : null
          }
          onSubmit={handleUpdateTxn}
          onDelete={handleDeleteTxn}
          onNavigateToWishlist={() => {
            setIsEditTxnModalOpen(false);
            setSelectedTxnForEdit(null);
            setVaultSubTab('wishlist');
            setActiveTab('wishlist');
          }}
        />
      ) : (
        <EditTxnModal
          isOpen={isEditTxnModalOpen}
          onClose={() => {
            setIsEditTxnModalOpen(false);
            setSelectedTxnForEdit(null);
          }}
          transaction={selectedTxnForEdit}
          envelopes={envelopes}
          groups={envelopeGroups}
          onSubmit={handleUpdateTxn}
          onDelete={handleDeleteTxn}
        />
      )}

      {/* New Category Modal */}
      <NewCategoryModal
        isOpen={isCategoryModalOpen}
        onClose={() => setIsCategoryModalOpen(false)}
        groups={envelopeGroups}
        onSubmit={handleCreateCategory}
      />

      {/* Edit Category (Envelope) Modal */}
      <EditCategoryModal
        isOpen={isEditCategoryModalOpen}
        onClose={() => {
          setIsEditCategoryModalOpen(false);
          setSelectedEnvelopeForEdit(null);
        }}
        envelope={selectedEnvelopeForEdit}
        groups={envelopeGroups}
        onUpdate={handleUpdateCategory}
        onDelete={handleDeleteCategory}
        onEditGroup={handleSelectGroupForEdit}
      />

      {/* Edit Envelope Group Modal */}
      <EditGroupModal
        isOpen={isEditGroupModalOpen}
        onClose={() => {
          setIsEditGroupModalOpen(false);
          setSelectedGroupForEdit(null);
        }}
        group={selectedGroupForEdit}
        onUpdate={handleUpdateGroup}
        onDelete={handleDeleteGroup}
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
