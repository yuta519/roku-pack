/**
 * Roku Pack backend: a Google Apps Script web app bound to the "Roku Pack DB" spreadsheet.
 * Paste this file into Extensions > Apps Script (see README), run `setup` once from the editor,
 * then deploy as a web app: Execute as Me, Who has access Anyone. Every request is refused unless
 * it carries a valid Google ID token for this app's client ID and the email is in `members`.
 *
 * All logic is in handleRequest, which gets its Google services as `deps`, so it runs under
 * Node in the tests (test/backend.test.ts) and in demo mode.
 */

var TABS = {
  // google_sub: the member's Google account id, recorded on their first sign-in.
  members: ['email', 'display_name', 'joined_at', 'google_sub'],
  // user_sub: the Google account id from the verified token. Rows belong to it, not to the email,
  // so someone who later gets a recycled email address never sees or claims the old holder's rows.
  workouts: ['id', 'user_email', 'date', 'raw_text', 'created_at', 'user_sub'],
  sets: ['entry_id', 'exercise', 'set', 'reps', 'weight_kg'],
};
var MEMBER_SUB_COLUMN = 3;
var WORKOUT_SUB_COLUMN = 5;

var LIMITS = {
  noteChars: 5000,
  exerciseChars: 100,
  exercises: 50,
  sets: 500,
  reps: 1000,
  kg: 1000,
  setNumber: 1000,
  feedPage: 50,
  bodyChars: 200000,
  // created_at must be after this and at most a day ahead of now.
  earliestTime: Date.UTC(2020, 0, 1),
  futureMs: 24 * 60 * 60 * 1000,
};

// Entry ids are canonical UUIDs, as the app makes them (lower case).
var UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
var GOOGLE_ISSUERS = ['accounts.google.com', 'https://accounts.google.com'];
// A good token check is reused for at most this long (and never past the token's expiry).
var TOKEN_CACHE_SECONDS = 300;

function ok(extra) {
  var result = { ok: true };
  Object.keys(extra || {}).forEach(function (key) {
    result[key] = extra[key];
  });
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

// The verified { email, sub }, or null. Fails closed on any doubt.
function verifyIdToken(idToken, deps) {
  if (typeof idToken !== 'string' || idToken.length < 20 || idToken.length > 4096 || !/^[A-Za-z0-9._-]+$/.test(idToken)) {
    return null;
  }
  var nowSeconds = Math.floor(deps.nowMs() / 1000);

  // Quota guard: read the payload (no signature check) and refuse tokens that cannot be ours before asking
  // Google. This stops junk and scanners using up the tokeninfo quota; it does not stop a caller who sends
  // a well-formed token. tokeninfo below is the real check.
  var unverified = readJwtPayload(idToken, deps);
  if (!unverified || unverified.aud !== deps.clientId || !(Number(unverified.exp) > nowSeconds)) return null;

  var cacheKey = 'idtoken:' + deps.sha256Hex(idToken);
  var cached = deps.cache.get(cacheKey);
  if (cached) {
    var known = JSON.parse(cached);
    return claimsAreValid(known, deps.clientId, nowSeconds) ? { email: normaliseEmail(known.email), sub: known.sub } : null;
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

  var keep = { aud: claims.aud, iss: claims.iss, exp: claims.exp, email: claims.email, email_verified: claims.email_verified, sub: claims.sub };
  var seconds = Math.min(TOKEN_CACHE_SECONDS, Number(claims.exp) - nowSeconds);
  if (seconds > 0) deps.cache.put(cacheKey, JSON.stringify(keep), seconds);
  return { email: normaliseEmail(claims.email), sub: claims.sub };
}

function readJwtPayload(idToken, deps) {
  var parts = idToken.split('.');
  if (parts.length !== 3) return null;
  try {
    var payload = JSON.parse(deps.decodeBase64Url(parts[1]));
    return payload && typeof payload === 'object' ? payload : null;
  } catch (e) {
    return null;
  }
}

function claimsAreValid(claims, clientId, nowSeconds) {
  return (
    !!claims &&
    typeof claims.email === 'string' &&
    claims.email.indexOf('@') > 0 &&
    typeof claims.sub === 'string' &&
    claims.sub.length > 0 &&
    claims.aud === clientId &&
    GOOGLE_ISSUERS.indexOf(claims.iss) !== -1 &&
    Number(claims.exp) > nowSeconds &&
    (claims.email_verified === true || claims.email_verified === 'true')
  );
}

// email → { name, sub, row }. A Map, so no email can collide with an object's built-in names.
function readMembers(db) {
  var members = new Map();
  db.readRows('members').forEach(function (row, index) {
    var email = normaliseEmail(row[0]);
    if (email) members.set(email, { name: cellText(row[1]).trim() || 'Friend', sub: cellText(row[MEMBER_SUB_COLUMN]).trim(), row: index });
  });
  return members;
}

// Trust on first use: the first sign-in records the Google account id; later requests must match it,
// so someone who gets a recycled email address cannot take over the member.
// Returns the members map for the rest of the request (members is read once), or null if refused.
function checkMemberAccount(caller, deps) {
  var members = readMembers(deps.db);
  var member = members.get(caller.email);
  if (!member) return null;
  if (member.sub) return member.sub === caller.sub ? members : null;
  return deps.lock.withLock(function () {
    var fresh = readMembers(deps.db);
    var row = fresh.get(caller.email);
    if (!row) return null;
    if (!row.sub) {
      deps.db.setCell('members', row.row, MEMBER_SUB_COLUMN, asText(caller.sub));
      deps.flush();
      row.sub = caller.sub;
      return fresh;
    }
    return row.sub === caller.sub ? fresh : null;
  });
}

// ---- The request ----

function handleRequest(body, deps) {
  try {
    if (!deps.clientId || !deps.db) return fail('not_configured');
    if (!body || typeof body !== 'object' || Array.isArray(body)) return fail('bad_request');

    var caller = verifyIdToken(body.idToken, deps);
    if (!caller) return fail('unauthenticated');

    var members = checkMemberAccount(caller, deps);
    if (!members) return fail('not_member');

    var action = typeof body.action === 'string' ? ACTIONS.get(body.action) : undefined;
    if (!action) return fail('unknown_action');
    return action(body, { email: caller.email, sub: caller.sub, members: members }, deps);
  } catch (e) {
    // Never return or log details: they could include data or the token.
    return fail('server_error');
  }
}

var ACTIONS = new Map([
  [
    'whoami',
    function (body, caller) {
      return ok({ displayName: caller.members.get(caller.email).name });
    },
  ],
  [
    'save',
    function (body, caller, deps) {
      var entry = validateEntry(body.entry, deps.nowMs());
      if (!entry) return fail('bad_request');
      return deps.lock.withLock(function () {
        var existing = deps.db.readRows('workouts').filter(function (row) {
          return cellText(row[0]) === entry.id;
        })[0];
        if (existing) {
          // A retry of the caller's own save writes nothing; anyone else's id (by Google account) is refused.
          return cellText(existing[WORKOUT_SUB_COLUMN]) === caller.sub ? ok({ saved: false }) : fail('conflict');
        }
        deps.db.ensureTab('workouts', TABS.workouts);
        deps.db.ensureTab('sets', TABS.sets);
        // Sets with no workouts row are left from a save that was interrupted; they are not this entry's.
        deps.db.deleteRows('sets', function (row) {
          return cellText(row[0]) === entry.id;
        });
        // Sets first, the workouts row last: a workouts row means "fully saved".
        if (entry.sets.length > 0) {
          deps.db.appendRows(
            'sets',
            entry.sets.map(function (s) {
              return [asText(entry.id), asText(s.exercise), s.set, s.reps, s.weight_kg];
            }),
          );
        }
        deps.flush();
        deps.db.appendRows('workouts', [
          [asText(entry.id), asText(caller.email), asText(entry.date), asText(entry.raw_text), asText(entry.created_at), asText(caller.sub)],
        ]);
        deps.flush();
        return ok({ saved: true });
      });
    },
  ],
  [
    'history',
    function (body, caller, deps) {
      var workouts = deps.db
        .readRows('workouts')
        .filter(function (row) {
          return cellText(row[WORKOUT_SUB_COLUMN]) === caller.sub;
        })
        .map(workoutFromRow);
      return ok({ workouts: workouts, sets: setsFor(deps.db, workouts) });
    },
  ],
  [
    'feed',
    function (body, caller, deps) {
      var limit = Math.max(1, Math.min(LIMITS.feedPage, Math.floor(Number(body.limit) || LIMITS.feedPage)));
      var cursor = null;
      if (body.cursor !== undefined && body.cursor !== null) {
        cursor = decodeCursor(body.cursor);
        if (!cursor) return fail('bad_request');
      }

      // Only rows whose Google account is a current member's (members.google_sub); by display name, never by email.
      var memberBySub = new Map();
      caller.members.forEach(function (member) {
        if (member.sub) memberBySub.set(member.sub, member);
      });
      var posts = deps.db
        .readRows('workouts')
        .filter(function (row) {
          return memberBySub.has(cellText(row[WORKOUT_SUB_COLUMN]));
        })
        .map(function (row) {
          var sub = cellText(row[WORKOUT_SUB_COLUMN]);
          var workout = workoutFromRow(row);
          workout.author = memberBySub.get(sub).name;
          workout.isYou = sub === caller.sub;
          workout.time = Math.max(0, Date.parse(workout.created_at) || 0);
          return workout;
        })
        .sort(newestFirst);
      if (cursor) {
        posts = posts.filter(function (p) {
          return newestFirst(p, cursor) > 0;
        });
      }

      var page = posts.slice(0, limit);
      var setsById = new Map();
      setsFor(deps.db, page).forEach(function (s) {
        if (!setsById.has(s.entry_id)) setsById.set(s.entry_id, []);
        setsById.get(s.entry_id).push({ exercise: s.exercise, set: s.set, reps: s.reps, weight_kg: s.weight_kg });
      });
      return ok({
        items: page.map(function (p) {
          return { id: p.id, author: p.author, isYou: p.isYou, date: p.date, created_at: p.created_at, raw_text: p.raw_text, sets: setsById.get(p.id) || [] };
        }),
        nextCursor: posts.length > limit ? encodeCursor(page[page.length - 1]) : null,
      });
    },
  ],
]);

// Newest first; ties by id, so paging never repeats or skips a post.
function newestFirst(a, b) {
  if (a.time !== b.time) return b.time - a.time;
  return a.id < b.id ? 1 : a.id > b.id ? -1 : 0;
}

// "<time ms>|<id>": decodeCursor(encodeCursor(p)) gives back p's time and id.
function encodeCursor(post) {
  return post.time + '|' + encodeURIComponent(post.id);
}

function decodeCursor(value) {
  var match = /^(\d{1,15})\|([^|]{1,200})$/.exec(String(value));
  if (!match) return null;
  try {
    return { time: Number(match[1]), id: decodeURIComponent(match[2]) };
  } catch (e) {
    return null;
  }
}

function workoutFromRow(row) {
  return { id: cellText(row[0]), date: cellText(row[2]).slice(0, 10), raw_text: cellText(row[3]), created_at: cellText(row[4]) };
}

// Sets of these workouts, in the order saved. Sets with no workouts row are left out.
function setsFor(db, workouts) {
  var ids = new Set(
    workouts.map(function (w) {
      return w.id;
    }),
  );
  var sets = [];
  db.readRows('sets').forEach(function (row) {
    var entryId = cellText(row[0]);
    var numbers = [row[2], row[3], row[4]].map(Number);
    if (!ids.has(entryId) || row[2] === '' || numbers.some(function (n) { return !isFinite(n); })) return;
    sets.push({ entry_id: entryId, exercise: cellText(row[1]), set: numbers[0], reps: numbers[1], weight_kg: numbers[2] });
  });
  return sets;
}

// ---- Checking what the app sends ----

function validateEntry(entry, nowMs) {
  if (!entry || typeof entry !== 'object') return null;
  var id = entry.id;
  var date = entry.date;
  var created = entry.created_at;
  var text = entry.raw_text;
  if (typeof id !== 'string' || !UUID.test(id)) return null;
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  if (typeof created !== 'string' || created.length > 40) return null;
  var time = Date.parse(created);
  if (!isFinite(time) || time < LIMITS.earliestTime || time > nowMs + LIMITS.futureMs) return null;
  if (typeof text !== 'string' || !text.trim() || text.length > LIMITS.noteChars) return null;

  var rawSets = entry.sets === undefined ? [] : entry.sets;
  if (!Array.isArray(rawSets) || rawSets.length > LIMITS.sets) return null;
  var names = new Set();
  var sets = [];
  for (var i = 0; i < rawSets.length; i++) {
    var s = rawSets[i];
    if (!s || typeof s !== 'object' || typeof s.exercise !== 'string') return null;
    var name = s.exercise.trim();
    if (!name || name.length > LIMITS.exerciseChars) return null;
    if (!isWhole(s.set, 1, LIMITS.setNumber) || !isWhole(s.reps, 1, LIMITS.reps)) return null;
    if (typeof s.weight_kg !== 'number' || !isFinite(s.weight_kg) || s.weight_kg < 0 || s.weight_kg > LIMITS.kg) return null;
    names.add(name.toLowerCase());
    sets.push({ exercise: name, set: s.set, reps: s.reps, weight_kg: s.weight_kg });
  }
  if (names.size > LIMITS.exercises) return null;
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

// Run once from the editor. A web app cannot see its bound spreadsheet ("getActiveSpreadsheet" is not
// available there), so this saves the spreadsheet's id for requests to open, and creates the tabs.
function setup() {
  var spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
  PropertiesService.getScriptProperties().setProperty('DB_SPREADSHEET_ID', spreadsheet.getId());
  var db = spreadsheetDb(spreadsheet);
  ensureTabs(db);
  // Headers in full, e.g. the google_sub column on a members tab made earlier.
  Object.keys(TABS).forEach(function (tab) {
    spreadsheet.getSheetByName(tab).getRange(1, 1, 1, TABS[tab].length).setValues([TABS[tab]]);
  });
}

function realDeps() {
  var properties = PropertiesService.getScriptProperties();
  // Only the id saved by setup; never one from the request.
  var spreadsheetId = properties.getProperty('DB_SPREADSHEET_ID');
  return {
    clientId: properties.getProperty('GOOGLE_CLIENT_ID') || '',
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
    decodeBase64Url: function (text) {
      var padded = text;
      while (padded.length % 4) padded += '=';
      return Utilities.newBlob(Utilities.base64DecodeWebSafe(padded)).getDataAsString('UTF-8');
    },
    flush: function () {
      SpreadsheetApp.flush();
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
    db: spreadsheetId ? spreadsheetDb(SpreadsheetApp.openById(spreadsheetId)) : null,
  };
}

function spreadsheetDb(spreadsheet) {
  function rowsOf(sheet, tab) {
    if (!sheet || sheet.getLastRow() < 2) return [];
    return sheet.getRange(2, 1, sheet.getLastRow() - 1, TABS[tab].length).getValues();
  }
  return {
    readRows: function (tab) {
      return rowsOf(spreadsheet.getSheetByName(tab), tab);
    },
    appendRows: function (tab, rows) {
      var sheet = spreadsheet.getSheetByName(tab);
      sheet.getRange(sheet.getLastRow() + 1, 1, rows.length, TABS[tab].length).setValues(rows);
    },
    deleteRows: function (tab, matches) {
      var sheet = spreadsheet.getSheetByName(tab);
      var rows = rowsOf(sheet, tab);
      // From the bottom, so earlier row numbers stay right.
      for (var i = rows.length - 1; i >= 0; i--) {
        if (matches(rows[i])) sheet.deleteRow(i + 2);
      }
    },
    setCell: function (tab, row, column, value) {
      spreadsheet.getSheetByName(tab).getRange(row + 2, column + 1).setValue(value);
    },
    ensureTab: function (tab, header) {
      if (spreadsheet.getSheetByName(tab)) return;
      spreadsheet.insertSheet(tab).getRange(1, 1, 1, header.length).setValues([header]);
    },
  };
}

// For the tests and demo mode (Node / the app bundle). Apps Script has no `module`.
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { handleRequest: handleRequest, ensureTabs: ensureTabs, parseBody: parseBody, validateEntry: validateEntry, TABS: TABS, LIMITS: LIMITS };
}
