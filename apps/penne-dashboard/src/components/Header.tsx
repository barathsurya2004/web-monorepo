import React, { useEffect, useRef, useState } from 'react';
import { User } from '@packages/types';
import { RefreshCw, ExternalLink, CircleUserRound } from 'lucide-react';
import { UserHeaderSkeleton } from './Skeleton';
interface HeaderProps { user: User | null; sheetUrl?: string; onRefresh?: () => void; isLoadingUser?: boolean; isLoadingAny?: boolean; isFetching?: boolean; isProfileActive?: boolean; onOpenProfile?: () => void; }
export const Header: React.FC<HeaderProps> = ({ user, sheetUrl, onRefresh, isLoadingUser, isLoadingAny, isFetching = false, isProfileActive = false, onOpenProfile }) => {
 const userName = user?.name || 'Your account';
 const [syncStatus,setSyncStatus] = useState<'idle'|'syncing'|'synced'>('idle');
 const wasFetching = useRef(isFetching);
 const timeoutRef = useRef<ReturnType<typeof setTimeout>|null>(null);
 useEffect(()=>{ if(isFetching){ if(timeoutRef.current) clearTimeout(timeoutRef.current); setSyncStatus('syncing'); } else if(wasFetching.current){ setSyncStatus('synced'); timeoutRef.current=setTimeout(()=>setSyncStatus('idle'),2200); } wasFetching.current=isFetching; return ()=>{if(timeoutRef.current)clearTimeout(timeoutRef.current)}; },[isFetching]);
 const refresh=()=>{if(syncStatus==='syncing'||isLoadingAny)return;setSyncStatus('syncing');onRefresh?.()};
 return <header className="app-header"><div className="app-header-inner">
  <a href="#" className="brand-lockup" aria-label="Penne home"><span className="brand-mark">p.</span><span className="brand-word">penne<span className="brand-period">.</span><small>PERSONAL FINANCE</small></span></a>
  <div className="header-tools"><span className="sync-label" aria-live="polite"><span className={`sync-dot ${syncStatus==='syncing'?'is-syncing':syncStatus==='synced'?'is-synced':''}`}/>{syncStatus==='syncing'?'Syncing':syncStatus==='synced'?'Up to date':'Your data is private'}</span>
   {sheetUrl&&<a className="header-link" href={sheetUrl} target="_blank" rel="noopener noreferrer">Spreadsheet <ExternalLink size={13}/></a>}
   {onRefresh&&<button className="icon-button" onClick={refresh} disabled={syncStatus==='syncing'||isLoadingAny} aria-label="Refresh data"><RefreshCw size={16} className={syncStatus==='syncing'||isLoadingAny?'spin':''}/></button>}
   {isLoadingUser?<UserHeaderSkeleton/>:<button className={`profile-button ${isProfileActive?'active':''}`} onClick={onOpenProfile} aria-label={`Open settings for ${userName}`}><CircleUserRound size={17}/><span>{userName.split(' ')[0]}</span></button>}
  </div></div></header>;
};
