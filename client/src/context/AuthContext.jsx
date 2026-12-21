import { createContext, useContext, useEffect, useState } from 'react';
import {
  onAuthStateChanged,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import { auth, googleProvider } from '../lib/firebase.js';
import { api } from '../lib/api.js';

const AuthContext = createContext(null);
export const useAuth = () => useContext(AuthContext);

const GIFTER_KEY = 'giftly_gifter_session';

export function AuthProvider({ children }) {
  const [receiver, setReceiver] = useState(null); // Firebase user
  const [loading, setLoading] = useState(true);

  // Gifter session is remembered on the device so they don't sign in again.
  const [gifter, setGifter] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem(GIFTER_KEY)) || null;
    } catch {
      return null;
    }
  });

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setReceiver(user);
      if (user) {
        try {
          await api.bootstrap();
        } catch (e) {
          console.error('bootstrap failed', e);
        }
      }
      setLoading(false);
    });
    return unsub;
  }, []);

  // ---- Receiver auth ----
  const loginEmail = (email, pw) => signInWithEmailAndPassword(auth, email, pw);
  const registerEmail = (email, pw) => createUserWithEmailAndPassword(auth, email, pw);
  const loginGoogle = () => signInWithPopup(auth, googleProvider);
  const logoutReceiver = () => signOut(auth);

  // ---- Gifter session ----
  const gifterLogin = async (email, code) => {
    const data = await api.gifterLogin(email, code);
    const session = {
      gifterId: data.gifter.id,
      name: data.gifter.name,
      avatar: data.gifter.avatar,
      receiverEmail: email,
      code,
    };
    localStorage.setItem(GIFTER_KEY, JSON.stringify(session));
    setGifter(session);
    return data;
  };
  const setGifterAvatar = async (avatar) => {
    await api.gifterAvatar(gifter.gifterId, avatar);
    const next = { ...gifter, avatar };
    localStorage.setItem(GIFTER_KEY, JSON.stringify(next));
    setGifter(next);
  };
  const logoutGifter = () => {
    localStorage.removeItem(GIFTER_KEY);
    setGifter(null);
  };

  return (
    <AuthContext.Provider
      value={{
        receiver,
        gifter,
        loading,
        loginEmail,
        registerEmail,
        loginGoogle,
        logoutReceiver,
        gifterLogin,
        setGifterAvatar,
        logoutGifter,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}
