// Connects the game to Firebase (Auth + Realtime Database).
// The game was written against a small "room / db / user" interface;
// this file provides that interface on top of Firebase.
import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js';
import { getAuth, signInAnonymously } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js';
import { getDatabase, ref, set, get, push, onValue, onDisconnect, remove, query, limitToLast, serverTimestamp }
  from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js';

const done = v => window.__fb && window.__fb.resolve(v);
const cfg = window.FIREBASE_CONFIG;

function err(code, message){ const e = new Error(message || code); e.code = code; return e; }
function plain(v){ return v === undefined ? null : JSON.parse(JSON.stringify(v)); }

// ---------- rooms: each open tab is a "peer" with a presence object ----------
function makeRoom(db, uid, tab){
  const rooms = new Map();
  async function join(name){
    if (typeof name !== 'string' || !/^[a-z0-9][a-z0-9_-]{0,47}$/.test(name)) throw err('invalid_argument', 'bad room name');
    if (rooms.has(name)) return rooms.get(name);
    const base = ref(db, 'rooms/' + name + '/peers');
    const mine = ref(db, 'rooms/' + name + '/peers/' + tab);
    let me = {}, last = {}, list = Object.freeze([]), left = false, timer = null;
    const handlers = new Set(), errHandlers = new Set();
    const build = () => {
      list = Object.freeze(Object.entries(last).filter(([, x]) => x && typeof x === 'object').map(([k, x]) => Object.freeze({
        peer: k, by: typeof x.uid === 'string' ? x.uid : null, isMe: x.uid === uid, sameTab: k === tab,
        kind: 'viewer', guest: false, updatedAt: Date.now(),
        presence: Object.freeze(k === tab ? Object.assign({}, me) : (x.p && typeof x.p === 'object' ? x.p : {}))
      })));
      if (!list.some(p => p.sameTab) && !left) list = Object.freeze(list.concat([Object.freeze({peer:tab, by:uid, isMe:true, sameTab:true, kind:'viewer', guest:false, updatedAt:Date.now(), presence:Object.freeze(Object.assign({}, me))})]));
      for (const h of handlers) setTimeout(() => { try { h({peers:list, joined:[], left:[], updated:[]}); } catch (e) { console.error(e); } }, 0);
    };
    try {
      // Create our entry first: the rules check the disconnect cleanup against existing data.
      await set(mine, {uid, at: serverTimestamp(), p: {}});
      await onDisconnect(mine).remove();
    } catch (e) { throw err('upstream_error', String(e && e.message)); }
    // Always write the whole entry (uid + presence), so it is recreated if a connection drop removed it.
    const writeMine = () => set(mine, {uid, at: serverTimestamp(), p: plain(me)});
    let wasDown = false;
    const unConn = onValue(ref(db, '.info/connected'), snap => {
      if (left) return;
      if (snap.val() === true){
        if (wasDown){ writeMine().then(() => onDisconnect(mine).remove()).catch(e => console.warn('rejoin failed', e)); }
        wasDown = false;
      } else wasDown = true;
    }, () => {});
    const unsub = onValue(base, snap => { last = snap.val() || {}; build(); },
      e => { for (const h of errHandlers) try { h({code:'upstream_error', message:String(e && e.message)}); } catch (x) {} });
    const room = {
      name,
      async presence(patch){
        if (left) throw err('invalid_argument', 'left');
        for (const [k, v] of Object.entries(patch || {})) { if (v === null) delete me[k]; else me[k] = plain(v); }
        if (JSON.stringify(me).length > 6000) throw err('invalid_argument', 'presence too large');
        build();
        clearTimeout(timer);
        timer = setTimeout(() => { if (!left) writeMine().catch(e => console.warn('presence write failed', e)); }, 30);
      },
      peers: () => list,
      onPeers(fn, onErr){ handlers.add(fn); if (onErr) errHandlers.add(onErr); setTimeout(() => fn({peers:list, joined:list, left:[], updated:[]}), 0); return () => { handlers.delete(fn); if (onErr) errHandlers.delete(onErr); }; },
      emit: async () => {}, on: () => () => {},
      connected: () => true, onConnection: fn => { setTimeout(() => fn(true), 0); return () => {}; },
      async leave(){
        if (left) return; left = true; clearTimeout(timer); unsub(); try { unConn(); } catch (e) {} handlers.clear(); rooms.delete(name);
        try { await onDisconnect(mine).cancel(); } catch (e) {}
        try { await remove(mine); } catch (e) {}
      }
    };
    rooms.set(name, room);
    return room;
  }
  return { join };
}

// ---------- documents: used for the leaderboard (ranks/<uid>) ----------
function mapErr(e){ return err(/permission/i.test(String(e && e.message)) ? 'invalid_argument' : 'unavailable', String(e && e.message)); }
function makeDb(db){
  const snapOf = s => ({ exists: s.exists(), data: () => s.exists() ? s.val() : undefined, metadata: {fromCache:false, hasPendingWrites:false} });
  return {
    doc(path){
      const r = ref(db, path);
      return {
        get: async () => snapOf(await get(r)),
        set: async data => { try { await set(r, plain(data)); } catch (e) { throw mapErr(e); } },
        delete: async () => { try { await remove(r); } catch (e) { throw mapErr(e); } }
      };
    },
    collection(path){
      return { add: async data => { try { return await push(ref(db, path), plain(data)); } catch (e) { throw mapErr(e); } },
        limit(n){ return { onSnapshot(next, onErr){
        return onValue(query(ref(db, path), limitToLast(n)), s => {
          const v = s.val() || {};
          next({ docs: Object.entries(v).map(([id, d]) => ({ id, exists: true, data: () => d })), metadata: {fromCache:false} });
        }, e => onErr && onErr({code:'unavailable', message:String(e && e.message)}));
      } }; } };
    }
  };
}

(async () => {
  if (!cfg || !cfg.apiKey || !cfg.databaseURL || /PASTE/.test(cfg.apiKey)) {
    console.warn('Firebase config missing: edit public/firebase-config.js'); done(null); return;
  }
  try {
    const app = initializeApp(cfg);
    const auth = getAuth(app);
    await auth.authStateReady();
    const user = auth.currentUser || (await signInAnonymously(auth)).user;
    const db = getDatabase(app);
    const tab = 't' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
    // Moderators: add your Player ID under "admins" in the Realtime Database (see README).
    const isAdmin = async () => { try { return (await get(ref(db, 'admins/' + user.uid))).exists(); } catch (e) { return false; } };
    done({ room: makeRoom(db, user.uid, tab), db: makeDb(db), user: { id: async () => user.uid, canEdit: isAdmin, isOwner: isAdmin } });
  } catch (e) {
    console.error('Firebase start failed', e); done(null);
  }
})();
