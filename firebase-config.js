/**
 * Firebase v11+ Modular SDK Konfiguration für Campus Commuters
 * Ersetze die Werte in `firebaseConfig` mit den Zugangsdaten aus deiner
 * Firebase Console (Projekteinstellungen -> Deine Apps -> Web-App).
 */
import { initializeApp } from 'https://www.gstatic.com/firebasejs/11.6.0/firebase-app.js';
import { getFirestore } from 'https://www.gstatic.com/firebasejs/11.6.0/firebase-firestore.js';

const firebaseConfig = {
  apiKey: 'DEIN_FIREBASE_API_KEY',
  authDomain: 'dein-projekt.firebaseapp.com',
  projectId: 'dein-projekt-id',
  storageBucket: 'dein-projekt.firebasestorage.app',
  messagingSenderId: '123456789012',
  appId: '1:123456789012:web:abcdef1234567890'
};

/**
 * Prüft, ob echte Firebase-Zugangsdaten hinterlegt wurden.
 * Falls noch die Standardwerte drinstehen, schaltet app.js automatisch
 * in einen lokalen Vorschau-Modus, damit der Prototyp sofort testbar bleibt.
 */
export const isFirebaseConfigured =
  Boolean(firebaseConfig.apiKey) &&
  !firebaseConfig.apiKey.startsWith('DEIN_') &&
  Boolean(firebaseConfig.projectId) &&
  !firebaseConfig.projectId.startsWith('dein-');

let app = null;
let db = null;

if (isFirebaseConfigured) {
  app = initializeApp(firebaseConfig);
  db = getFirestore(app);
}

export { app, db };
