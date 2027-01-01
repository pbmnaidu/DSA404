"use client";

import { getApp, getApps, initializeApp } from "firebase/app";
import { getAuth, type Auth } from "firebase/auth";
import { getFirestore, type Firestore } from "firebase/firestore";
import { getMessaging, isSupported, type Messaging } from "firebase/messaging";

const firebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
};

function getClientApp() {
  if (!firebaseConfig.apiKey || !firebaseConfig.projectId) {
    throw new Error("Firebase client configuration is missing");
  }
  return getApps().length ? getApp() : initializeApp(firebaseConfig);
}

// Delay initialization until a client feature actually uses Firebase.
function lazyClient<T extends object>(create: () => T): T {
  let instance: T | undefined;
  return new Proxy({} as T, {
    getPrototypeOf() {
      instance ??= create();
      return Object.getPrototypeOf(instance);
    },
    get(_target, key) {
      instance ??= create();
      const value = Reflect.get(instance, key, instance);
      return typeof value === "function" ? value.bind(instance) : value;
    },
  });
}

const configured = Boolean(firebaseConfig.apiKey && firebaseConfig.projectId);
export const auth = configured ? getAuth(getClientApp()) : lazyClient<Auth>(() => getAuth(getClientApp()));
export const db = configured ? getFirestore(getClientApp()) : lazyClient<Firestore>(() => getFirestore(getClientApp()));

export async function getMessagingIfSupported(): Promise<Messaging | null> {
  if (typeof window === "undefined" || typeof navigator === "undefined") return null;
  try {
    if (!(await isSupported())) return null;
    const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
    return getMessaging(app);
  } catch (error) {
    console.warn("[push] Firebase Messaging is unavailable in this browser:", error);
    return null;
  }
}
