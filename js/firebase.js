
import { initializeApp } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js";

import { getAuth } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js";

import { getFirestore } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js";

// LKC FINDER Firebase configuration
const firebaseConfig = {
    apiKey: "AIzaSyAw56Tas6Qtey4MUhothLsKPbB_V86lvJ4",
    authDomain: "find-12212.firebaseapp.com",
    projectId: "find-12212",
    storageBucket: "find-12212.firebasestorage.app",
    messagingSenderId: "370225435458",
    appId: "1:370225435458:web:a1ef80c3130c8d3c5eaedb",
    measurementId: "G-38NTPLS46Y"
};

// Initialize Firebase
const app = initializeApp(firebaseConfig);

// Initialize Authentication
const auth = getAuth(app);

// Initialize Firestore Database
const db = getFirestore(app);

// Export for use throughout LKC FINDER
export { app, auth, db };
