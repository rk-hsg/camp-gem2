/**
 * Campus Commuters · Frontend-Logik & Echtzeit-Firestore-Integration
 * Startstrecke: Zürich HB ↔ St. Gallen (IC 1, 07:07 Uhr, Wagen 7)
 */
import { db, isFirebaseConfigured } from './firebase-config.js';
import {
  collection,
  doc,
  getDoc,
  setDoc,
  deleteDoc,
  addDoc,
  onSnapshot,
  query,
  orderBy,
  limit,
  serverTimestamp
} from 'https://www.gstatic.com/firebasejs/11.6.0/firebase-firestore.js';

// ============================================================================
// KONSTANTEN & DEMO-DATEN
// ============================================================================
const STORAGE_KEY_PROFILE = 'campus_commuters_profile_v1';
const STORAGE_KEY_LOCAL_DB = 'campus_commuters_local_fallback_v1';

const TRAIN_ID = 'ic1-0707';
const ROUTE_ID = 'zh-sg';

const DEFAULT_PROFILE = {
  userId: `hsg-${Math.random().toString(36).slice(2, 10)}`,
  name: 'Lea B.',
  study: 'BWL, 3. Semester',
  station: 'Zürich HB',
  route: 'Zürich HB → St. Gallen (HSG)',
  days: ['Di', 'Mi', 'Do'],
  intent: 'Lernen',
  isHost: false
};

const DEMO_PASSENGERS = [
  {
    id: 'demo-mara',
    name: 'Mara K.',
    study: 'SIM Master, 2. Semester',
    station: 'Zürich HB',
    intent: 'Lernen',
    isHost: true,
    joinedAtMs: Date.now() - 1000 * 60 * 18
  },
  {
    id: 'demo-jonas',
    name: 'Jonas S.',
    study: 'BWL, 5. Semester',
    station: 'Winterthur',
    intent: 'Lernen',
    isHost: false,
    joinedAtMs: Date.now() - 1000 * 60 * 12
  },
  {
    id: 'demo-amira',
    name: 'Amira H.',
    study: 'VWL, 3. Semester',
    station: 'Zürich HB',
    intent: 'Reden',
    isHost: false,
    joinedAtMs: Date.now() - 1000 * 60 * 8
  },
  {
    id: 'demo-lukas',
    name: 'Lukas M.',
    study: 'Law & Economics, 4. Semester',
    station: 'Winterthur',
    intent: 'Nur mitfahren',
    isHost: false,
    joinedAtMs: Date.now() - 1000 * 60 * 4
  }
];

const DEMO_MESSAGES = [
  {
    id: 'seed-msg-1',
    userId: 'demo-mara',
    author: 'Mara K.',
    isHost: true,
    text: 'Guten Morgen zusammen! Ich habe im Wagen 7, Oberdeck direkt nach der Treppe zwei 4er-Tische freigehalten.',
    createdAtMs: Date.now() - 1000 * 60 * 22
  },
  {
    id: 'seed-msg-2',
    userId: 'demo-jonas',
    author: 'Jonas S.',
    isHost: false,
    text: 'Top, danke Mara! Ich steige in Winterthur zu und bringe die Corporate-Finance-Folien mit.',
    createdAtMs: Date.now() - 1000 * 60 * 14
  },
  {
    id: 'seed-msg-3',
    userId: 'demo-amira',
    author: 'Amira H.',
    isHost: false,
    text: 'Hol mir am HB noch kurz einen Kaffee, bin um 07:03 im Wagen 7!',
    createdAtMs: Date.now() - 1000 * 60 * 6
  }
];

const DEMO_RSVPS = [
  { id: 'demo-mara', name: 'Mara K.', status: 'going' },
  { id: 'demo-jonas', name: 'Jonas S.', status: 'going' },
  { id: 'demo-amira', name: 'Amira H.', status: 'maybe' }
];

// ============================================================================
// APP-STATE
// ============================================================================
const state = {
  activeTab: 'heute',
  profile: loadProfile(),
  passengers: [],
  messages: [],
  rsvps: [],
  useLocalFallback: !isFirebaseConfigured,
  toastTimer: null
};

// ============================================================================
// HILFSFUNKTIONEN
// ============================================================================
function escapeHtml(value = '') {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getInitials(name = 'HS') {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'HS';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function formatTime(msOrTimestamp) {
  let date;
  if (!msOrTimestamp) {
    date = new Date();
  } else if (typeof msOrTimestamp.toDate === 'function') {
    date = msOrTimestamp.toDate();
  } else {
    date = new Date(msOrTimestamp);
  }
  return date.toLocaleTimeString('de-CH', { hour: '2-digit', minute: '2-digit' });
}

function showToast(message) {
  const toastBox = document.getElementById('toast-box');
  const toastMessage = document.getElementById('toast-message');
  if (!toastBox || !toastMessage) return;

  toastMessage.textContent = message;
  toastBox.classList.remove('opacity-0', 'translate-y-3');
  toastBox.classList.add('opacity-100', 'translate-y-0');

  clearTimeout(state.toastTimer);
  state.toastTimer = setTimeout(() => {
    toastBox.classList.remove('opacity-100', 'translate-y-0');
    toastBox.classList.add('opacity-0', 'translate-y-3');
  }, 2600);
}

function refreshIcons() {
  if (window.lucide && typeof window.lucide.createIcons === 'function') {
    window.lucide.createIcons();
  }
}

// ============================================================================
// PROFIL-PERSISTENZ (localStorage)
// ============================================================================
function loadProfile() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_PROFILE);
    if (!raw) {
      localStorage.setItem(STORAGE_KEY_PROFILE, JSON.stringify(DEFAULT_PROFILE));
      return { ...DEFAULT_PROFILE };
    }
    const parsed = JSON.parse(raw);
    return {
      ...DEFAULT_PROFILE,
      ...parsed,
      days: Array.isArray(parsed.days) ? parsed.days : [...DEFAULT_PROFILE.days]
    };
  } catch {
    return { ...DEFAULT_PROFILE };
  }
}

function saveProfileLocal(profile) {
  state.profile = { ...profile };
  localStorage.setItem(STORAGE_KEY_PROFILE, JSON.stringify(state.profile));
}

// ============================================================================
// LOKALER FALLBACK-SPEICHER (nur aktiv, wenn Firebase noch nicht konfiguriert)
// ============================================================================
function loadLocalFallbackDb() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_LOCAL_DB);
    if (raw) return JSON.parse(raw);
  } catch {
    // ignorieren und neu initialisieren
  }
  const initial = {
    passengers: [...DEMO_PASSENGERS],
    messages: [...DEMO_MESSAGES],
    rsvps: [...DEMO_RSVPS]
  };
  localStorage.setItem(STORAGE_KEY_LOCAL_DB, JSON.stringify(initial));
  return initial;
}

function saveLocalFallbackDb(data) {
  localStorage.setItem(STORAGE_KEY_LOCAL_DB, JSON.stringify(data));
}

function syncFromLocalFallback() {
  const localDb = loadLocalFallbackDb();
  state.passengers = localDb.passengers;
  state.messages = localDb.messages;
  state.rsvps = localDb.rsvps;
  renderAll();
}

// ============================================================================
// FIRESTORE INITIALISIERUNG & DEMO-DATEN-SEEDING
// ============================================================================
async function seedFirestoreIfEmpty() {
  const metaRef = doc(db, 'meta', 'seed_v1');
  const metaSnap = await getDoc(metaRef);

  if (metaSnap.exists()) {
    return;
  }

  // Demo-Teilnehmer im Zug anlegen
  for (const p of DEMO_PASSENGERS) {
    await setDoc(doc(db, 'trains', TRAIN_ID, 'passengers', p.id), {
      name: p.name,
      study: p.study,
      station: p.station,
      intent: p.intent,
      isHost: p.isHost,
      joinedAtMs: p.joinedAtMs,
      joinedAt: serverTimestamp()
    });
  }

  // Demo-Nachrichten im Streckenchat anlegen
  for (const msg of DEMO_MESSAGES) {
    await setDoc(doc(db, 'routes', ROUTE_ID, 'messages', msg.id), {
      userId: msg.userId,
      author: msg.author,
      isHost: msg.isHost,
      text: msg.text,
      createdAtMs: msg.createdAtMs,
      createdAt: serverTimestamp()
    });
  }

  // Demo-Stammtisch-Antworten anlegen
  for (const rsvp of DEMO_RSVPS) {
    await setDoc(doc(db, 'routes', ROUTE_ID, 'stammtisch_rsvps', rsvp.id), {
      name: rsvp.name,
      status: rsvp.status,
      updatedAt: serverTimestamp()
    });
  }

  // Seed-Marker setzen, damit Demo-Daten nur einmal erstellt werden
  await setDoc(metaRef, {
    seeded: true,
    createdAt: serverTimestamp()
  });
}

async function initFirestoreListeners() {
  try {
    await seedFirestoreIfEmpty();

    // 1. Live-Listener: Teilnehmer im Zug
    const passengersRef = collection(db, 'trains', TRAIN_ID, 'passengers');
    onSnapshot(passengersRef, (snapshot) => {
      state.passengers = snapshot.docs
        .map((docSnap) => ({ id: docSnap.id, ...docSnap.data() }))
        .sort((a, b) => {
          if (a.isHost && !b.isHost) return -1;
          if (!a.isHost && b.isHost) return 1;
          return (a.joinedAtMs || 0) - (b.joinedAtMs || 0);
        });
      renderHeute();
      renderStreckeStats();
    });

    // 2. Live-Listener: Streckenchat
    const messagesQuery = query(
      collection(db, 'routes', ROUTE_ID, 'messages'),
      orderBy('createdAtMs', 'asc'),
      limit(60)
    );
    onSnapshot(messagesQuery, (snapshot) => {
      state.messages = snapshot.docs.map((docSnap) => ({
        id: docSnap.id,
        ...docSnap.data()
      }));
      renderChat();
    });

    // 3. Live-Listener: Stammtisch-Zusagen
    const rsvpsRef = collection(db, 'routes', ROUTE_ID, 'stammtisch_rsvps');
    onSnapshot(rsvpsRef, (snapshot) => {
      state.rsvps = snapshot.docs.map((docSnap) => ({
        id: docSnap.id,
        ...docSnap.data()
      }));
      renderRsvp();
    });
  } catch (error) {
    console.error('Firestore-Fehler, wechsle auf lokalen Vorschau-Modus:', error);
    enableLocalFallbackMode();
  }
}

function enableLocalFallbackMode() {
  state.useLocalFallback = true;
  const banner = document.getElementById('demo-mode-banner');
  const label = document.getElementById('connection-label');
  if (banner) banner.classList.remove('hidden');
  if (label) label.textContent = 'Demo';
  syncFromLocalFallback();
  refreshIcons();
}

// ============================================================================
// DATEN-AKTIONEN (Firestore + Local Fallback)
// ============================================================================
function isCurrentUserOnboard() {
  return state.passengers.some((p) => p.id === state.profile.userId);
}

async function toggleCheckIn() {
  const alreadyOnboard = isCurrentUserOnboard();
  const { userId, name, study, station, intent, isHost } = state.profile;

  if (state.useLocalFallback) {
    const localDb = loadLocalFallbackDb();
    if (alreadyOnboard) {
      localDb.passengers = localDb.passengers.filter((p) => p.id !== userId);
      showToast('Du hast den Wagen 7 verlassen.');
    } else {
      localDb.passengers.push({
        id: userId,
        name,
        study,
        station,
        intent,
        isHost,
        joinedAtMs: Date.now()
      });
      showToast(
        intent === 'Nur mitfahren'
          ? 'Du fährst unsichtbar im Wagen 7 mit.'
          : 'Du sitzt jetzt im Wagen 7 dabei!'
      );
    }
    saveLocalFallbackDb(localDb);
    syncFromLocalFallback();
    return;
  }

  try {
    const passengerRef = doc(db, 'trains', TRAIN_ID, 'passengers', userId);
    if (alreadyOnboard) {
      await deleteDoc(passengerRef);
      showToast('Du hast den Wagen 7 verlassen.');
    } else {
      await setDoc(passengerRef, {
        name,
        study,
        station,
        intent,
        isHost,
        joinedAtMs: Date.now(),
        joinedAt: serverTimestamp()
      });
      showToast(
        intent === 'Nur mitfahren'
          ? 'Du fährst unsichtbar im Wagen 7 mit.'
          : 'Du sitzt jetzt im Wagen 7 dabei!'
      );
    }
  } catch (error) {
    console.error('Fehler beim Check-in:', error);
    showToast('Verbindung zu Firestore fehlgeschlagen.');
  }
}

async function setStammtischRsvp(newStatus) {
  const { userId, name } = state.profile;
  const current = state.rsvps.find((r) => r.id === userId);
  const toggleOff = current && current.status === newStatus;

  if (state.useLocalFallback) {
    const localDb = loadLocalFallbackDb();
    localDb.rsvps = localDb.rsvps.filter((r) => r.id !== userId);
    if (!toggleOff) {
      localDb.rsvps.push({ id: userId, name, status: newStatus });
      showToast(newStatus === 'going' ? 'Super, du bist beim Stammtisch dabei!' : 'Als «Vielleicht» vorgemerkt.');
    } else {
      showToast('Stammtisch-Status entfernt.');
    }
    saveLocalFallbackDb(localDb);
    syncFromLocalFallback();
    return;
  }

  try {
    const rsvpRef = doc(db, 'routes', ROUTE_ID, 'stammtisch_rsvps', userId);
    if (toggleOff) {
      await deleteDoc(rsvpRef);
      showToast('Stammtisch-Status entfernt.');
    } else {
      await setDoc(rsvpRef, {
        name,
        status: newStatus,
        updatedAt: serverTimestamp()
      });
      showToast(newStatus === 'going' ? 'Super, du bist beim Stammtisch dabei!' : 'Als «Vielleicht» vorgemerkt.');
    }
  } catch (error) {
    console.error('Fehler beim Stammtisch-RSVP:', error);
    showToast('Status konnte nicht gespeichert werden.');
  }
}

async function sendChatMessage(text) {
  const trimmed = text.trim();
  if (!trimmed) return;

  const payload = {
    userId: state.profile.userId,
    author: state.profile.name,
    isHost: state.profile.isHost,
    text: trimmed,
    createdAtMs: Date.now()
  };

  if (state.useLocalFallback) {
    const localDb = loadLocalFallbackDb();
    localDb.messages.push({ id: `local-${Date.now()}`, ...payload });
    saveLocalFallbackDb(localDb);
    syncFromLocalFallback();
    return;
  }

  try {
    await addDoc(collection(db, 'routes', ROUTE_ID, 'messages'), {
      ...payload,
      createdAt: serverTimestamp()
    });
  } catch (error) {
    console.error('Fehler beim Senden der Nachricht:', error);
    showToast('Nachricht konnte nicht gesendet werden.');
  }
}

async function syncProfileToFirestore() {
  const { userId, name, study, station, route, days, intent, isHost } = state.profile;

  if (state.useLocalFallback) {
    if (isCurrentUserOnboard()) {
      const localDb = loadLocalFallbackDb();
      localDb.passengers = localDb.passengers.map((p) =>
        p.id === userId ? { ...p, name, study, station, intent, isHost } : p
      );
      saveLocalFallbackDb(localDb);
      syncFromLocalFallback();
    }
    return;
  }

  try {
    // 1. Nutzerprofil in Firestore speichern
    await setDoc(
      doc(db, 'users', userId),
      {
        name,
        study,
        station,
        route,
        days,
        intent,
        isHost,
        updatedAt: serverTimestamp()
      },
      { merge: true }
    );

    // 2. Falls Nutzer aktuell im Zug sitzt, Live-Eintrag direkt aktualisieren
    if (isCurrentUserOnboard()) {
      await setDoc(
        doc(db, 'trains', TRAIN_ID, 'passengers', userId),
        {
          name,
          study,
          station,
          intent,
          isHost,
          updatedAt: serverTimestamp()
        },
        { merge: true }
      );
    }
  } catch (error) {
    console.error('Fehler beim Synchronisieren des Profils:', error);
  }
}

// ============================================================================
// RENDERING: TAB 1 (HEUTE)
// ============================================================================
function getIntentBadgeHtml(intent) {
  if (intent === 'Lernen') {
    return `<span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-hsg-50 border border-hsg-200/80 text-hsg-700 text-[11px] font-bold">
      <i data-lucide="book-open" class="w-3 h-3"></i>Lernen
    </span>`;
  }
  if (intent === 'Reden') {
    return `<span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-sky-50 border border-sky-200/80 text-sky-700 text-[11px] font-bold">
      <i data-lucide="message-circle" class="w-3 h-3"></i>Reden
    </span>`;
  }
  return `<span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-slate-100 border border-slate-200 text-slate-600 text-[11px] font-bold">
    <i data-lucide="headphones" class="w-3 h-3"></i>Nur mitfahren
  </span>`;
}

function renderHeute() {
  const lernen = state.passengers.filter((p) => p.intent === 'Lernen');
  const reden = state.passengers.filter((p) => p.intent === 'Reden');
  const mitfahren = state.passengers.filter((p) => p.intent === 'Nur mitfahren');
  const visiblePassengers = state.passengers.filter((p) => p.intent !== 'Nur mitfahren');

  // Zähler aktualisieren
  document.getElementById('total-onboard-badge').textContent = state.passengers.length;
  document.getElementById('count-lernen').textContent = lernen.length;
  document.getElementById('count-reden').textContent = reden.length;
  document.getElementById('count-mitfahren').textContent = mitfahren.length;

  // Aktuelle Absicht & Check-in-Button aktualisieren
  const intentLabelEl = document.getElementById('current-intent-label');
  const btnCheckin = document.getElementById('btn-toggle-checkin');
  const onboard = isCurrentUserOnboard();
  const intent = state.profile.intent;

  intentLabelEl.textContent = intent;

  if (onboard) {
    btnCheckin.className =
      'w-full py-3.5 px-4 rounded-xl font-bold text-sm transition-all duration-200 active:scale-[0.98] flex items-center justify-center gap-2 border border-hsg-200 bg-hsg-50 hover:bg-hsg-100 text-hsg-800';
    btnCheckin.innerHTML = `
      <i data-lucide="check-circle-2" class="w-4 h-4 text-hsg-700"></i>
      <span>Im Wagen 7 eingecheckt · Verlassen</span>
    `;
  } else {
    let ctaText = 'Zum Lernen dazusetzen';
    if (intent === 'Reden') ctaText = 'Zum Reden dazusetzen';
    if (intent === 'Nur mitfahren') ctaText = 'Unsichtbar mitfahren';

    btnCheckin.className =
      'w-full py-3.5 px-4 rounded-xl font-bold text-sm transition-all duration-200 active:scale-[0.98] flex items-center justify-center gap-2 shadow-sm bg-hsg-700 hover:bg-hsg-800 text-white';
    btnCheckin.innerHTML = `
      <i data-lucide="plus-circle" class="w-4 h-4"></i>
      <span>${escapeHtml(ctaText)}</span>
    `;
  }

  // Teilnehmer-Karten rendern
  const listEl = document.getElementById('passengers-list');
  const cards = [];

  visiblePassengers.forEach((p) => {
    const isMe = p.id === state.profile.userId;
    const initials = getInitials(p.name);
    const avatarBg = p.isHost
      ? 'bg-hsg-700 text-white'
      : isMe
        ? 'bg-emerald-100 text-hsg-800 ring-2 ring-hsg-600/30'
        : 'bg-slate-100 text-slate-700';

    cards.push(`
      <article class="bg-white rounded-2xl border ${isMe ? 'border-hsg-300 ring-1 ring-hsg-100' : 'border-slate-200/80'} p-3.5 shadow-card transition hover:border-hsg-200">
        <div class="flex items-start justify-between gap-3">
          <div class="flex items-start gap-3 min-w-0">
            <div class="w-10 h-10 rounded-xl ${avatarBg} font-bold text-xs flex items-center justify-center shrink-0">
              ${escapeHtml(initials)}
            </div>
            <div class="min-w-0">
              <div class="flex items-center flex-wrap gap-1.5">
                <h4 class="text-sm font-bold text-slate-900 truncate">${escapeHtml(p.name)}${isMe ? ' (Du)' : ''}</h4>
                ${
                  p.isHost
                    ? `<span class="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-hsg-700 text-white text-[10px] font-bold tracking-wide">
                        <i data-lucide="star" class="w-2.5 h-2.5"></i>Host
                      </span>`
                    : ''
                }
              </div>
              <p class="text-xs text-slate-500 truncate mt-0.5">${escapeHtml(p.study)}</p>
              <p class="text-[11px] font-medium text-slate-400 flex items-center gap-1 mt-1.5">
                <i data-lucide="map-pin" class="w-3 h-3 text-hsg-600"></i>
                steigt ${escapeHtml(p.station)} ein
              </p>
            </div>
          </div>
          <div class="shrink-0">
            ${getIntentBadgeHtml(p.intent)}
          </div>
        </div>
      </article>
    `);
  });

  // Anonymisierte Karte für "Nur mitfahren"
  if (mitfahren.length > 0) {
    const includesMe = mitfahren.some((p) => p.id === state.profile.userId);
    const label =
      mitfahren.length === 1
        ? '1 Mitglied (Nur mitfahren · nicht sichtbar)'
        : `${mitfahren.length} Mitglieder (Nur mitfahren · nicht sichtbar)`;

    cards.push(`
      <article class="rounded-2xl border border-dashed border-slate-300/90 bg-slate-50/90 p-3.5 flex items-center gap-3">
        <div class="w-9 h-9 rounded-xl bg-white border border-slate-200 text-slate-400 flex items-center justify-center shrink-0">
          <i data-lucide="eye-off" class="w-4 h-4"></i>
        </div>
        <div class="min-w-0">
          <p class="text-xs font-semibold text-slate-600">${escapeHtml(label)}</p>
          ${
            includesMe
              ? '<p class="text-[11px] text-hsg-700 font-medium mt-0.5">Inklusive dir · dein Name bleibt verborgen</p>'
              : '<p class="text-[11px] text-slate-400 mt-0.5">Anonym im Zug eingecheckt</p>'
          }
        </div>
      </article>
    `);
  }

  if (cards.length === 0) {
    listEl.innerHTML = `
      <div class="bg-white rounded-2xl border border-slate-200/80 p-6 text-center">
        <p class="text-sm font-semibold text-slate-700">Noch niemand eingecheckt</p>
        <p class="text-xs text-slate-400 mt-1">Mach den Anfang und setz dich in Wagen 7 dazu!</p>
      </div>
    `;
  } else {
    listEl.innerHTML = cards.join('');
  }

  refreshIcons();
}

// ============================================================================
// RENDERING: TAB 2 (STRECKE, STAMMTISCH & CHAT)
// ============================================================================
function renderStreckeStats() {
  const statsEl = document.getElementById('route-stats');
  if (!statsEl) return;
  const activeLearners = Math.max(11, 9 + state.passengers.filter((p) => p.intent === 'Lernen').length);
  statsEl.textContent = `38 Mitglieder · ${activeLearners} im Lernzug · 3 Hosts`;
}

function renderRsvp() {
  const goingCount = state.rsvps.filter((r) => r.status === 'going').length;
  const maybeCount = state.rsvps.filter((r) => r.status === 'maybe').length;
  const myRsvp = state.rsvps.find((r) => r.id === state.profile.userId);

  document.getElementById('rsvp-going-count').textContent = goingCount;
  document.getElementById('rsvp-maybe-count').textContent = maybeCount;

  const btnGoing = document.getElementById('btn-rsvp-going');
  const btnMaybe = document.getElementById('btn-rsvp-maybe');

  if (myRsvp && myRsvp.status === 'going') {
    btnGoing.className =
      'py-2.5 px-3 rounded-xl text-xs font-bold border transition-all active:scale-[0.98] flex items-center justify-center gap-1.5 border-hsg-700 bg-hsg-700 text-white shadow-sm';
  } else {
    btnGoing.className =
      'py-2.5 px-3 rounded-xl text-xs font-bold border transition-all active:scale-[0.98] flex items-center justify-center gap-1.5 border-slate-200 bg-white text-slate-700 hover:bg-hsg-50 hover:border-hsg-200';
  }

  if (myRsvp && myRsvp.status === 'maybe') {
    btnMaybe.className =
      'py-2.5 px-3 rounded-xl text-xs font-bold border transition-all active:scale-[0.98] flex items-center justify-center gap-1.5 border-amber-500 bg-amber-50 text-amber-800 shadow-sm';
  } else {
    btnMaybe.className =
      'py-2.5 px-3 rounded-xl text-xs font-bold border transition-all active:scale-[0.98] flex items-center justify-center gap-1.5 border-slate-200 bg-white text-slate-700 hover:bg-amber-50 hover:border-amber-200';
  }
}

function renderChat() {
  const container = document.getElementById('chat-messages');
  if (!container) return;

  if (state.messages.length === 0) {
    container.innerHTML = `
      <div class="text-center text-xs text-slate-400 py-8">
        Noch keine Nachrichten. Sag Hallo an die Strecke!
      </div>
    `;
    return;
  }

  container.innerHTML = state.messages
    .map((msg) => {
      const isMe = msg.userId === state.profile.userId;
      const time = formatTime(msg.createdAtMs || msg.createdAt);

      if (isMe) {
        return `
          <div class="flex flex-col items-end">
            <div class="max-w-[82%] rounded-2xl rounded-br-md bg-hsg-700 text-white px-3.5 py-2.5 shadow-sm">
              <p class="text-xs leading-relaxed break-words">${escapeHtml(msg.text)}</p>
            </div>
            <span class="text-[10px] text-slate-400 mt-1 mr-1">Du · ${escapeHtml(time)}</span>
          </div>
        `;
      }

      return `
        <div class="flex flex-col items-start">
          <div class="flex items-center gap-1.5 mb-1 ml-1">
            <span class="text-[11px] font-bold text-slate-700">${escapeHtml(msg.author)}</span>
            ${
              msg.isHost
                ? '<span class="px-1.5 py-0.5 rounded bg-hsg-50 border border-hsg-200 text-[9px] font-bold text-hsg-700 uppercase">Host</span>'
                : ''
            }
          </div>
          <div class="max-w-[85%] rounded-2xl rounded-bl-md bg-white border border-slate-200/80 text-slate-800 px-3.5 py-2.5 shadow-sm">
            <p class="text-xs leading-relaxed break-words">${escapeHtml(msg.text)}</p>
          </div>
          <span class="text-[10px] text-slate-400 mt-1 ml-1">${escapeHtml(time)}</span>
        </div>
      `;
    })
    .join('');

  // Automatisch zur neuesten Nachricht scrollen
  container.scrollTop = container.scrollHeight;
}

// ============================================================================
// RENDERING: TAB 3 (PROFIL)
// ============================================================================
function renderProfile() {
  const { name, study, station, route, days, intent, isHost } = state.profile;

  document.getElementById('profile-avatar').textContent = getInitials(name);
  document.getElementById('profile-display-name').textContent = name;
  document.getElementById('profile-display-study').textContent = study;
  document.getElementById('profile-host-pill').classList.toggle('hidden', !isHost);

  document.getElementById('input-name').value = name;
  document.getElementById('input-study').value = study;
  document.getElementById('input-station').value = station;
  document.getElementById('input-route').value = route;

  // Wochentags-Buttons stylen
  document.querySelectorAll('.day-btn').forEach((btn) => {
    const active = days.includes(btn.dataset.day);
    if (active) {
      btn.className =
        'day-btn py-2.5 rounded-xl text-xs font-bold border transition-all active:scale-95 bg-hsg-700 border-hsg-700 text-white shadow-sm';
    } else {
      btn.className =
        'day-btn py-2.5 rounded-xl text-xs font-bold border transition-all active:scale-95 bg-slate-50 border-slate-200 text-slate-500 hover:border-hsg-300';
    }
  });

  // Radio-Button für Absicht setzen
  const radio = document.querySelector(`input[name="intent"][value="${intent}"]`);
  if (radio) radio.checked = true;
}

function renderAll() {
  renderHeute();
  renderStreckeStats();
  renderRsvp();
  renderChat();
  renderProfile();
}

// ============================================================================
// NAVIGATION (3 TABS)
// ============================================================================
function switchTab(tabName) {
  state.activeTab = tabName;

  // Panels umschalten
  document.querySelectorAll('.tab-panel').forEach((panel) => {
    const isTarget = panel.id === `tab-${tabName}`;
    panel.classList.toggle('hidden', !isTarget);
    if (isTarget) {
      panel.classList.remove('tab-animate');
      void panel.offsetWidth; // Reflow für saubere Animation
      panel.classList.add('tab-animate');
    }
  });

  // Bottom-Nav-Buttons aktualisieren
  document.querySelectorAll('.nav-btn').forEach((btn) => {
    const isActive = btn.dataset.tab === tabName;
    const indicator = btn.querySelector('.nav-indicator');
    const label = btn.querySelector('span');

    if (isActive) {
      btn.classList.remove('text-slate-400', 'hover:text-slate-600');
      btn.classList.add('text-hsg-700');
      indicator.classList.remove('bg-transparent');
      indicator.classList.add('bg-hsg-50');
      label.classList.remove('font-semibold');
      label.classList.add('font-bold');
    } else {
      btn.classList.remove('text-hsg-700');
      btn.classList.add('text-slate-400', 'hover:text-slate-600');
      indicator.classList.remove('bg-hsg-50');
      indicator.classList.add('bg-transparent');
      label.classList.remove('font-bold');
      label.classList.add('font-semibold');
    }
  });

  // Bei Wechsel auf Strecke Chat nach unten scrollen
  if (tabName === 'strecke') {
    const chatBox = document.getElementById('chat-messages');
    if (chatBox) chatBox.scrollTop = chatBox.scrollHeight;
  }

  document.getElementById('main-content').scrollTop = 0;
  refreshIcons();
}

// ============================================================================
// EVENT-LISTENER & STARTUP
// ============================================================================
function bindEvents() {
  // Bottom-Navigation
  document.querySelectorAll('.nav-btn').forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  });

  // Schnellwechsel zur Absicht im Profil
  document.getElementById('btn-quick-change-intent').addEventListener('click', () => {
    switchTab('profil');
  });

  // Live Check-in / Check-out im Zug
  document.getElementById('btn-toggle-checkin').addEventListener('click', toggleCheckIn);

  // Stammtisch RSVP Buttons
  document.getElementById('btn-rsvp-going').addEventListener('click', () => setStammtischRsvp('going'));
  document.getElementById('btn-rsvp-maybe').addEventListener('click', () => setStammtischRsvp('maybe'));

  // Streckenchat absenden
  document.getElementById('chat-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const input = document.getElementById('chat-input');
    const text = input.value;
    if (!text.trim()) return;
    input.value = '';
    await sendChatMessage(text);
  });

  // Wochentags-Buttons im Profil
  document.querySelectorAll('.day-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const day = btn.dataset.day;
      const days = new Set(state.profile.days);
      if (days.has(day)) {
        days.delete(day);
      } else {
        days.add(day);
      }
      state.profile.days = ['Mo', 'Di', 'Mi', 'Do', 'Fr'].filter((d) => days.has(d));
      renderProfile();
    });
  });

  // Profil speichern
  document.getElementById('profile-form').addEventListener('submit', async (event) => {
    event.preventDefault();

    const name = document.getElementById('input-name').value.trim() || DEFAULT_PROFILE.name;
    const study = document.getElementById('input-study').value.trim() || DEFAULT_PROFILE.study;
    const station = document.getElementById('input-station').value;
    const route = document.getElementById('input-route').value;
    const selectedIntent = document.querySelector('input[name="intent"]:checked')?.value || 'Lernen';

    saveProfileLocal({
      ...state.profile,
      name,
      study,
      station,
      route,
      intent: selectedIntent
    });

    await syncProfileToFirestore();
    renderProfile();
    renderHeute();
    showToast('Pendelprofil gespeichert!');
  });
}

async function initApp() {
  bindEvents();
  renderProfile();
  refreshIcons();

  if (state.useLocalFallback) {
    enableLocalFallbackMode();
  } else {
    await initFirestoreListeners();
  }
}

initApp();
