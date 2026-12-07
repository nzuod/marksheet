import { initializeApp } from "https://www.gstatic.com/firebasejs/10.13.1/firebase-app.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/10.13.1/firebase-firestore.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/10.13.1/firebase-auth.js";

// ▼▼▼ 自分のFirebaseプロジェクトの設定に書き換えてください ▼▼▼
// Firebaseコンソール → プロジェクトの設定(歯車アイコン) → 全般 → 「マイアプリ」→ SDK の設定と構成 でコピーできます
const firebaseConfig = {
  apiKey: "AIzaSyDaNve7I6loJ6UHy_GD3XYexl8d4_HSNfQ",
  authDomain: "marksheet-app-64b36.firebaseapp.com",
  projectId: "marksheet-app-64b36",
  storageBucket: "marksheet-app-64b36.firebasestorage.app",
  messagingSenderId: "22038088035",
  appId: "1:22038088035:web:bf8b01018fcf4c95cb6b56",
  measurementId: "G-8VKWE3TB38"
};
// ▲▲▲ ここまで ▲▲▲

const fbApp = initializeApp(firebaseConfig);
export const db = getFirestore(fbApp);
export const auth = getAuth(fbApp);
