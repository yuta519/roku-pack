/**
 * Roku Pack backend: a Google Apps Script web app bound to the "Roku Pack DB" spreadsheet.
 * Paste this file into Extensions > Apps Script (see README). Deploy as a web app:
 * Execute as Me, Who has access Anyone. Every request is refused unless it carries a valid
 * Google ID token for this app's client ID and the email is in the `members` tab.
 *
 * All logic is in handleRequest, which gets its Google services as `deps`, so it runs under
 * Node in the tests (test/backend.test.ts) and in demo mode.
 */

var TABS = {
  members: ['email', 'display_name', 'joined_at'],
  workouts: ['id', 'user_email', 'date', 'raw_text', 'created_at'],
  sets: ['entry_id', 'exercise', 'set', 'reps', 'weight_kg'],
};

var LIMITS = {
  noteChars: 5000,
  exerciseChars: 100,
  exercises: 50,
  sets: 500,
  reps: 1000,
  kg: 1000,
  setNumber: 1000,
  idChars: 64,
  feedPage: 50,
  bodyChars: 200000,
};

var GOOGLE_ISSUERS = ['accounts.google.com', 'https://accounts.google.com'];
// A good token check is reused for at most this long (and never past the token's expiry).
var TOKEN_CACHE_SECONDS = 300;

function ok(extra) {
  var result = { ok: true };
  for (var key in extra) result[key] = extra[key];
  return result;
}

function fail(error) {
  return { ok: false, error: error };
}

function normaliseEmail(value) {
  return String(value === undefined || value === null ? '' : value).trim().toLowerCase();
}

// Cells read back from Sheets: text stays text; a date typed by hand becomes ISO text.
function cellText(value) {
  if (value instanceof Date) return value.toISOString();
  return value === undefined || value === null ? '' : String(value);
}

// A leading "'" makes Sheets store the value as text: never a formula (= + - @) and never a date.
function asText(value) {
  return "'" + String(value);
}

// ---- Who is calling ----

// The verified email, or null. Fails closed on any doubt.
function verifyIdToken(idToken, deps) {
  if (typeof idToken !== 'string' || idToken.length < 20 || idToken.length > 4096 || !/^[A-Za-z0-9._-]+$/.test(idToken)) {
    return null;
  }
  var nowSeconds = Math.floor(deps.nowMs() / 1000);
  var cacheKey = 'idtoken:' + deps.sha256Hex(idToken);
  var cached = deps.cache.get(cacheKey);
  if (cached) {
    var known = JSON.parse(cached);
    return claimsAreValid(known, deps.clientId, nowSeconds) ? normaliseEmail(known.email) : null;
  }

  var response = deps.fetchTokenInfo(idToken);
  if (!response || response.status !== 200) return null;
  var claims;
  try {
    claims = JSON.parse(response.body);
  } catch (e) {
    return null;
  }
  if (!claimsAreValid(claims, deps.clientId, nowSeconds)) return null;

  var keep = { aud: claims.aud, iss: claims.iss, exp: claims.exp, email: claims.email, email_verified: claims.email_verified };
  var seconds = Math.min(TOKEN_CACHE_SECONDS, Number(claims.exp) - nowSeconds);
  if (seconds > 0) deps.cache.put(cacheKey, JSON.stringify(keep), seconds);
  return normaliseEmail(claims.email);
}

function claimsAreValid(claims, clientId, nowSeconds) {
  return (
    !!claims &&
    typeof claims.email === 'string' &&
    claims.email.indexOf('@') > 0 &&
    claims.aud === clientId &&
    GOOGLE_ISSUERS.indexOf(claims.iss) !== -1 &&
    Number(claims.exp) > nowSeconds &&
    (claims.email_verified === true || claims.email_verified === 'true')
  );
}

function readMembers(db) {
  var members = {};
  db.readRows('members').forEach(function (row) {
    var email = normaliseEmail(row[0]);
    if (email) members[email] = cellText(row[1]).trim() || 'Friend';
  });
  return members;
}

// ---- The request ----

function handleRequest(body, deps) {
  try {
    if (!deps.clientId) return fail('not_configured');
    if (!body || typeof body !== 'object' || Array.isArray(body)) return fail('bad_request');

    var email = verifyIdToken(body.idToken, deps);
    if (!email) return fail('unauthenticated');

    var members = readMembers(deps.db);
    if (!Object.prototype.hasOwnProperty.call(members, email)) return fail('not_member');

    if (!Object.prototype.hasOwnProperty.call(ACTIONS, body.action)) return fail('unknown_action');
    return ACTIONS[body.action](body, { email: email, members: members }, deps);
  } catch (e) {
    // Never return or log details: they could include data or the token.
    return fail('server_error');
  }
}

var ACTIONS = {
  whoami: function (body, caller) {
    return ok({ displayName: caller.members[caller.email] });
  },

  save: function (body, caller, deps) {
    var entry = validateEntry(body.entry);
    if (!entry) return fail('bad_request');
    return deps.lock.withLock(function () {
      var existing = deps.db.readRows('workouts').filter(function (row) {
        return cellText(row[0]) === entry.id;
      })[0];
      if (existing) {
        // A retry of the caller's own save writes nothing; someone else's id is refused.
        return normaliseEmail(existing[1]) === caller.email ? ok({ saved: false }) : fail('conflict');
      }
      deps.db.ensureTab('workouts', TABS.workouts);
      deps.db.ensureTab('sets', TABS.sets);
      // Sets first, the workouts row last: a workouts row means "fully saved".
      if (entry.sets.length > 0) {
        var setsThere = deps.db.readRows('sets').some(function (row) {
          return cellText(row[0]) === entry.id;
        });
        if (!setsThere) {
          deps.db.appendRows(
            'sets',
            entry.sets.map(function (s) {
              return [asText(entry.id), asText(s.exercise), s.set, s.reps, s.weight_kg];
            }),
          );
        }
      }
      deps.db.appendRows('workouts', [
        [asText(entry.id), asText(caller.email), asText(entry.date), asText(entry.raw_text), asText(entry.created_at)],
      ]);
      return ok({ saved: true });
    });
  },

  history: function (body, caller, deps) {
    var workouts = deps.db
      .readRows('workouts')
      .filter(function (row) {
        return normaliseEmail(row[1]) === caller.email;
      })
      .map(workoutFromRow);
    return ok({ workouts: workouts, sets: setsFor(deps.db, workouts) });
  },

  feed: function (body, caller, deps) {
    var limit = Math.max(1, Math.min(LIMITS.feedPage, Math.floor(Number(body.limit) || LIMITS.feedPage)));
    var cursor = null;
    if (body.cursor !== undefined && body.cursor !== null) {
      cursor = parseCursor(body.cursor);
      if (!cursor) return fail('bad_request');
    }

    // Only current members; by display name, never by email.
    var rows = deps.db.readRows('workouts').filter(function (row) {
      return Object.prototype.hasOwnProperty.call(caller.members, normaliseEmail(row[1]));
    });
    var posts = rows
      .map(function (row) {
        var email = normaliseEmail(row[1]);
        var workout = workoutFromRow(row);
        workout.author = caller.members[email];
        workout.isYou = email === caller.email;
        workout.time = Date.parse(workout.created_at) || 0;
        return workout;
      })
      .sort(newestFirst);
    if (cursor) posts = posts.filter(function (p) { return newestFirst(p, cursor) > 0; });

    var page = posts.slice(0, limit);
    var setsById = {};
    setsFor(deps.db, page).forEach(function (s) {
      (setsById[s.entry_id] = setsById[s.entry_id] || []).push({ exercise: s.exercise, set: s.set, reps: s.reps, weight_kg: s.weight_kg });
    });
    var last = page[page.length - 1];
    return ok({
      items: page.map(function (p) {
        return { id: p.id, author: p.author, isYou: p.isYou, date: p.date, created_at: p.created_at, raw_text: p.raw_text, sets: setsById[p.id] || [] };
      }),
      nextCursor: posts.length > limit ? last.time + '|' + last.id : null,
    });
  },
};

// Newest first; ties by id, so paging never repeats or skips a post.
function newestFirst(a, b) {
  if (a.time !== b.time) return b.time - a.time;
  return a.id < b.id ? 1 : a.id > b.id ? -1 : 0;
}

function parseCursor(value) {
  var match = /^(\d{1,15})\|([A-Za-z0-9-]{1,64})$/.exec(String(value));
  return match ? { time: Number(match[1]), id: match[2] } : null;
}

function workoutFromRow(row) {
  return { id: cellText(row[0]), date: cellText(row[2]).slice(0, 10), raw_text: cellText(row[3]), created_at: cellText(row[4]) };
}

// Sets of these workouts, in the order saved. Sets with no workouts row are left out.
function setsFor(db, workouts) {
  var ids = {};
  workouts.forEach(function (w) { ids[w.id] = true; });
  var sets = [];
  db.readRows('sets').forEach(function (row) {
    var entryId = cellText(row[0]);
    var numbers = [row[2], row[3], row[4]].map(Number);
    if (!ids[entryId] || numbers.some(function (n) { return !isFinite(n) || row[2] === ''; })) return;
    sets.push({ entry_id: entryId, exercise: cellText(row[1]), set: numbers[0], reps: numbers[1], weight_kg: numbers[2] });
  });
  return sets;
}

// ---- Checking what the app sends ----

function validateEntry(entry) {
  if (!entry || typeof entry !== 'object') return null;
  var id = entry.id;
  var date = entry.date;
  var created = entry.created_at;
  var text = entry.raw_text;
  if (typeof id !== 'string' || !/^[A-Za-z0-9-]{1,64}$/.test(id)) return null;
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  if (typeof created !== 'string' || created.length > 40 || !isFinite(Date.parse(created))) return null;
  if (typeof text !== 'string' || !text.trim() || text.length > LIMITS.noteChars) return null;

  var rawSets = entry.sets === undefined ? [] : entry.sets;
  if (!Array.isArray(rawSets) || rawSets.length > LIMITS.sets) return null;
  var names = {};
  var sets = [];
  for (var i = 0; i < rawSets.length; i++) {
    var s = rawSets[i];
    if (!s || typeof s !== 'object' || typeof s.exercise !== 'string') return null;
    var name = s.exercise.trim();
    if (!name || name.length > LIMITS.exerciseChars) return null;
    if (!isWhole(s.set, 1, LIMITS.setNumber) || !isWhole(s.reps, 1, LIMITS.reps)) return null;
    if (typeof s.weight_kg !== 'number' || !isFinite(s.weight_kg) || s.weight_kg < 0 || s.weight_kg > LIMITS.kg) return null;
    names[name.toLowerCase()] = true;
    sets.push({ exercise: name, set: s.set, reps: s.reps, weight_kg: s.weight_kg });
  }
  if (Object.keys(names).length > LIMITS.exercises) return null;
  return { id: id, date: date, created_at: created, raw_text: text, sets: sets };
}

function isWhole(value, min, max) {
  return typeof value === 'number' && Math.floor(value) === value && value >= min && value <= max;
}

// ---- Apps Script entry points (not run in tests) ----

function parseBody(e) {
  var text = e && e.postData && typeof e.postData.contents === 'string' ? e.postData.contents : null;
  if (text === null || text.length > LIMITS.bodyChars) return null;
  try {
    return JSON.parse(text);
  } catch (err) {
    return null;
  }
}

function ensureTabs(db) {
  Object.keys(TABS).forEach(function (tab) {
    db.ensureTab(tab, TABS[tab]);
  });
}

function json(result) {
  return ContentService.createTextOutput(JSON.stringify(result)).setMimeType(ContentService.MimeType.JSON);
}

// The browser sends text/plain JSON (no CORS preflight).
function doPost(e) {
  var body = parseBody(e);
  return json(body ? handleRequest(body, realDeps()) : fail('bad_request'));
}

// Nothing is served by GET.
function doGet() {
  return json(fail('unknown_action'));
}

// Run once from the editor: creates the tabs and headers.
function setup() {
  ensureTabs(realDeps().db);
}

function realDeps() {
  var spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
  return {
    clientId: PropertiesService.getScriptProperties().getProperty('GOOGLE_CLIENT_ID') || '',
    nowMs: function () {
      return Date.now();
    },
    fetchTokenInfo: function (idToken) {
      var response = UrlFetchApp.fetch('https://oauth2.googleapis.com/tokeninfo?id_token=' + encodeURIComponent(idToken), {
        method: 'get',
        muteHttpExceptions: true,
      });
      return { status: response.getResponseCode(), body: response.getContentText() };
    },
    sha256Hex: function (text) {
      return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, text, Utilities.Charset.UTF_8)
        .map(function (b) {
          return ('0' + (b & 0xff).toString(16)).slice(-2);
        })
        .join('');
    },
    cache: CacheService.getScriptCache(),
    lock: {
      withLock: function (fn) {
        var lock = LockService.getScriptLock();
        lock.waitLock(10000);
        try {
          return fn();
        } finally {
          lock.releaseLock();
        }
      },
    },
    db: {
      readRows: function (tab) {
        var sheet = spreadsheet.getSheetByName(tab);
        if (!sheet || sheet.getLastRow() < 2) return [];
        return sheet.getRange(2, 1, sheet.getLastRow() - 1, TABS[tab].length).getValues();
      },
      appendRows: function (tab, rows) {
        var sheet = spreadsheet.getSheetByName(tab);
        sheet.getRange(sheet.getLastRow() + 1, 1, rows.length, TABS[tab].length).setValues(rows);
      },
      ensureTab: function (tab, header) {
        if (spreadsheet.getSheetByName(tab)) return;
        spreadsheet.insertSheet(tab).getRange(1, 1, 1, header.length).setValues([header]);
      },
    },
  };
}

// For the tests and demo mode (Node / the app bundle). Apps Script has no `module`.
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { handleRequest: handleRequest, ensureTabs: ensureTabs, parseBody: parseBody, validateEntry: validateEntry, TABS: TABS, LIMITS: LIMITS };
}
