import React, { useEffect, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, User } from 'firebase/auth';
import { auth, googleProvider } from './firebase';
import { OwnerWebPanel } from './components/Dispatcher/OwnerWebPanel';
import { DriversLanding } from './components/DriverMode/DriversLanding';
import { OfflineIndicator } from './components/PWA/PWAInstallButton';
import { HomePage } from './components/Home/HomePage';
import { PartnerPage } from './components/Partner/PartnerPage';

type Page = 'home' | 'drivers' | 'owner' | 'partner';

/** The site is for information and dispatching: passengers order in the app or by phone. */
export default function App() {
  // ?panel=owner is the direct link to the owner panel (access is still checked by role).
  const [page, setPage] = useState<Page>(() => {
      const panel = new URLSearchParams(window.location.search).get('panel'); 
      return panel === 'owner' || panel === 'partner' ? panel : 'home';
  });
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [loginError, setLoginError] = useState('');
  useEffect(() => onAuthStateChanged(auth, setAuthUser), []);

  const login = async () => {
    setLoginError('');
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err: any) {
      if (err?.code !== 'auth/popup-closed-by-user') {
        console.error('Google Sign-In error:', err);
        setLoginError('Не удалось открыть окно входа Google');
      }
    }
  };
  const home = () => setPage('home');

  return (
    <div className="h-[100dvh] overflow-y-auto uber-scroll bg-[#f6f6f6] text-black">
      {page === 'home' ? (
        <HomePage onDrivers={() => setPage('drivers')} onOwner={() => setPage('owner')} onPartner={() => setPage('partner')} />
      ) : (
        <div className="p-4 sm:p-8">
          {loginError && <p className="mb-3 text-sm text-red-600">{loginError}</p>}
          {page === 'drivers' ? (
            <DriversLanding onExit={home} />
          ) : page === 'partner' ? (
            <PartnerPage authUser={authUser} onGoogleLogin={login} onExit={home} />
          ) : (
            <OwnerWebPanel authUser={authUser} onGoogleLogin={login} onExit={home} />
          )}
        </div>
      )}
      <OfflineIndicator />
    </div>
  );
}
