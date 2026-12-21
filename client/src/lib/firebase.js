import { initializeApp } from "firebase/app";
import { getAnalytics } from "firebase/analytics";
import { getAuth, GoogleAuthProvider } from "firebase/auth";

const firebaseConfig = {
  apiKey: "AIzaSyBoafTQxyx-poL7GH4htujdPUMwi7lcotg",
  authDomain: "giftly-ae2bc.firebaseapp.com",
  projectId: "giftly-ae2bc",
  storageBucket: "giftly-ae2bc.firebasestorage.app",
  messagingSenderId: "589738680769",
  appId: "1:589738680769:web:938604343060416575cf40",
  measurementId: "G-3FGVH1EPP4"
};

const app = initializeApp(firebaseConfig);

export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();

let analytics = null;

if (typeof window !== "undefined") {
  analytics = getAnalytics(app);
}

export { app, analytics };