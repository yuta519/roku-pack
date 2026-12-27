/**
 * Roku Pack backend: a Google Apps Script web app bound to the "Roku Pack DB" spreadsheet.
 * Paste this file into Extensions > Apps Script (see README), run `setup` once from the editor,
 * then deploy as a web app: Execute as Me, Who has access Anyone. Every request is refused unless
 * it carries a valid Google ID token for this app's client ID of someone in `members`.
 *
 * All logic is in handleRequest, which gets its Google services as `deps`, so it runs under
 * Node in the tests (test/backend.test.ts) and in demo mode.
 */

var TABS = {
  // user_id: our own id for the member, made by the script. google_sub: the Google account id, recorded on
  // first sign-in; it only links the Google account to the member.
  members: ['user_id', 'email', 'display_name', 'google_sub', 'joined_at'],
  exercises: ['id', 'category', 'name', 'created_by', 'created_at', 'name_ja'],
  // One gym visit, Start to Finish. Rows belong to user_id.
  workouts: ['id', 'user_id', 'started_at', 'finished_at', 'date'],
  // position: the set's order in the whole workout (1..N).
  sets: ['id', 'workout_id', 'exercise_id', 'position', 'reps', 'weight_kg'],
  voice_notes: ['id', 'workout_id', 'text', 'created_at'],
  kudos: ['workout_id', 'member_id', 'emoji', 'created_at'],
  comments: ['id', 'workout_id', 'member_id', 'body', 'created_at'],
  notifications: ['id', 'recipient_id', 'actor_id', 'type', 'workout_id', 'message', 'read', 'created_at'],
  notification_prefs: ['member_id', 'enabled', 'friend_activity', 'kudos', 'comments', 'updated_at'],
  pets: ['user_id', 'species', 'name', 'updated_at'],
  mcp_tokens: ['id', 'user_id', 'label', 'token_hash', 'scopes', 'created_at', 'expires_at', 'revoked_at', 'last_used_at'],
  badge_unlocks: ['user_id', 'kind', 'item_id', 'unlocked_at'],
  member_profiles: ['user_id', 'weight_kg', 'height_cm', 'age_bracket', 'region', 'bio', 'hobbies', 'visibility_json', 'updated_at'],
  follows: ['follower_id', 'following_id', 'created_at'],
  groups: ['id', 'name', 'created_by', 'created_at'],
  group_members: ['group_id', 'user_id', 'joined_at'],
  group_sessions: ['id', 'group_id', 'title', 'date', 'time', 'location', 'created_by', 'rsvps_json', 'created_at'],
  communities: ['id', 'name', 'description', 'visibility', 'host_id', 'member_ids_json', 'invited_ids_json', 'created_at'],
  community_events: ['id', 'community_id', 'title', 'description', 'date', 'time', 'location', 'visibility', 'host_id', 'invited_ids_json', 'rsvps_json', 'created_at'],
  push_subscriptions: ['user_id', 'endpoint', 'p256dh', 'auth', 'user_agent', 'created_at', 'updated_at'],
  training_plans: ['id', 'user_id', 'title', 'notes', 'exercises_json', 'source', 'created_at', 'updated_at'],
  partner_progress: ['user_id', 'species', 'xp', 'active_skin', 'updated_at'],
};
var MEMBER = { userId: 0, email: 1, name: 2, sub: 3 };
var WORKOUT = { id: 0, userId: 1, startedAt: 2, finishedAt: 3, date: 4 };
var PARTNER_PROGRESS = { userId: 0, species: 1, xp: 2, activeSkin: 3, updatedAt: 4 };
var MCP_TOKEN = { id: 0, userId: 1, label: 2, tokenHash: 3, scopes: 4, createdAt: 5, expiresAt: 6, revokedAt: 7, lastUsedAt: 8 };
var TRAINING_PLAN = { id: 0, userId: 1, title: 2, notes: 3, exercisesJson: 4, source: 5, createdAt: 6, updatedAt: 7 };
var TRAINING_PLAN_LIMITS = {
  maxPlans: 20,
  maxExercises: 20,
  titleChars: 80,
  notesChars: 500,
  exerciseNotesChars: 160,
  targetSets: 20,
  targetReps: 200,
  targetWeightKg: 1000,
};
var TRAINING_PLAN_SOURCES = ['manual', 'ai'];
var REACTION_EMOJIS = ['🔥', '💪', '👏', '🎉'];
var NOTIFICATION_TYPES = ['friend_activity', 'kudos', 'comments'];
var PET_SPECIES = ['shiba', 'bear', 'cat', 'fox', 'otter', 'owl'];
var PARTNER_SKINS = { classic: 0, suit: 150 };
var PARTNER_SKIN_IDS = ['classic', 'suit'];
var BADGE_IDS = ['first_workout', 'workouts_5', 'workouts_25', 'sets_50', 'sets_250', 'streak_3w', 'variety_4', 'volume_5000'];
var COMPANION_IDS = ['shiba', 'bear', 'cat', 'fox', 'otter', 'owl'];
var PROFILE_AGE_BRACKETS = ['', 'under-20', '20-29', '30-39', '40-49', '50+'];
var PROFILE_LIMITS = { weightKg: 500, heightCm: 300, regionChars: 48, bioChars: 240, hobbiesChars: 160 };
var COMMUNITY_LIMITS = { groupNameChars: 48, sessionTitleChars: 64, sessionLocationChars: 64 };
var RSVP_STATUSES = ['going', 'maybe', 'declined'];
var COMMUNITY_VISIBILITIES = ['public', 'closed'];
var OPEN_COMMUNITY_LIMITS = { nameChars: 48, descChars: 200, eventTitleChars: 64, eventLocationChars: 64 };
var MAX_NOTIFICATIONS_RETURN = 50;
var MCP_TOKEN_PREFIX = 'rpmcp_';
var MCP_TOKEN_TTL_MS = 90 * 24 * 60 * 60 * 1000;
var MCP_TOKEN_MAX_ACTIVE = 10;
var MCP_TOKEN_LABEL_CHARS = 40;
var MCP_SCOPES = ['read', 'read_write'];
var MCP_READ_ACTIONS = ['whoami', 'exercises', 'history', 'feed', 'getPet', 'listNotifications', 'getNotificationPrefs', 'listTrainingPlans'];
var MCP_WRITE_ACTIONS = ['addExercise', 'saveWorkout', 'updateWorkoutSets', 'deleteWorkout', 'toggleReaction', 'addComment', 'deleteComment', 'savePet', 'createTrainingPlan', 'updateTrainingPlan', 'deleteTrainingPlan'];
var MCP_MANAGEMENT_ACTIONS = ['createMcpToken', 'listMcpTokens', 'revokeMcpToken'];

// The same ids, in the same order, as src/categories.ts (checked by a test).
var CATEGORIES = ['chest', 'back', 'legs', 'shoulders', 'arms', 'core', 'cardio', 'other'];

// The app checks the same limits (src/limits.ts, checked by a test).
var LIMITS = {
  workoutHours: 12,
  sets: 100,
  voiceNotes: 20,
  voiceNoteChars: 2000,
  reps: 1000,
  kg: 1000,
  exerciseNameChars: 60,
  petNameChars: 24,
  catalog: 1000,
  feedPage: 50,
  commentChars: 280,
  commentsPerWorkout: 50,
  bodyChars: 200000,
  // Times must be after this and at most a day ahead of now.
  earliestTime: Date.UTC(2020, 0, 1),
  futureMs: 24 * 60 * 60 * 1000,
};

// Ids made by the app are canonical UUIDs (lower case).
var UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
var GOOGLE_ISSUERS = ['accounts.google.com', 'https://accounts.google.com'];
// A good token check is reused for at most this long (and never past the token's expiry).
var TOKEN_CACHE_SECONDS = 300;
var CATALOG_CACHE_KEY = 'catalog:v1';
var CATALOG_CACHE_SECONDS = 300;
var SESSION_TTL_SECONDS = 30 * 24 * 60 * 60;
var SESSION_PREFIX = 'rp1.';

function ok(extra) {
  var result = { ok: true };
  Object.keys(extra || {}).forEach(function (key) {
    result[key] = extra[key];
  });
  return result;
}

function fail(error, detail, issues) {
  var res = { ok: false, error: error };
  if (typeof detail === 'string' && detail) res.detail = detail;
  if (Array.isArray(issues) && issues.length > 0) res.issues = issues;
  return res;
}

function badRequest(issues) {
  var list = Array.isArray(issues) ? issues.filter(Boolean) : [];
  var detail = list.length === 1
    ? list[0].detail
    : list.length > 1
      ? list.map(function (item) { return item.detail; }).join('; ')
      : 'invalid request';
  return fail('bad_request', detail, list);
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

function constantTimeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  var diff = 0;
  for (var i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function issueSessionToken(caller, deps) {
  var nowSeconds = Math.floor(deps.nowMs() / 1000);
  var exp = nowSeconds + SESSION_TTL_SECONDS;
  var payload = JSON.stringify({ v: 1, sub: caller.sub, email: caller.email, iat: nowSeconds, exp: exp });
  var body = SESSION_PREFIX + deps.encodeBase64Url(payload);
  var sig = deps.hmacSha256Base64Url(body, deps.sessionSecret);
  return { token: body + '.' + sig, expiresAt: exp * 1000 };
}

function verifySessionToken(token, deps) {
  if (
    !deps.sessionSecret ||
    !deps.hmacSha256Base64Url ||
    typeof token !== 'string' ||
    token.indexOf(SESSION_PREFIX) !== 0 ||
    token.length > 4096
  ) {
    return null;
  }
  var parts = token.split('.');
  if (parts.length !== 3 || !parts[1] || !parts[2]) return null;
  var body = parts[0] + '.' + parts[1];
  var expectedSig = deps.hmacSha256Base64Url(body, deps.sessionSecret);
  if (!constantTimeEqual(parts[2], expectedSig)) return null;
  var payload;
  try {
    payload = JSON.parse(deps.decodeBase64Url(parts[1]));
  } catch (e) {
    return null;
  }
  var nowSeconds = Math.floor(deps.nowMs() / 1000);
  if (
    !payload ||
    typeof payload !== 'object' ||
    payload.v !== 1 ||
    typeof payload.sub !== 'string' ||
    !payload.sub ||
    typeof payload.email !== 'string' ||
    payload.email.indexOf('@') <= 0 ||
    !(Number(payload.exp) > nowSeconds)
  ) {
    return null;
  }
  return { email: normaliseEmail(payload.email), sub: payload.sub };
}

function verifyCallerToken(token, deps) {
  if (typeof token === 'string' && token.indexOf(SESSION_PREFIX) === 0) {
    return verifySessionToken(token, deps);
  }
  return verifyIdToken(token, deps);
}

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

// idOk: the user_id is blank (made on first sign-in), or canonical and on no other row. A row whose id is
// not never lets anyone in and shows nothing in the feed.
function readMembers(db) {
  var members = db.readRows('members').map(function (row, index) {
    return {
      row: index,
      userId: cellText(row[MEMBER.userId]).trim(),
      email: normaliseEmail(row[MEMBER.email]),
      name: cellText(row[MEMBER.name]).trim() || 'Friend',
      sub: cellText(row[MEMBER.sub]).trim(),
    };
  });
  var rowsById = new Map();
  members.forEach(function (m) {
    if (m.userId) rowsById.set(m.userId, (rowsById.get(m.userId) || 0) + 1);
  });
  members.forEach(function (m) {
    m.idOk = !m.userId || (UUID.test(m.userId) && rowsById.get(m.userId) === 1);
  });
  return members;
}

function asBool(val, fallback) {
  if (val === true || val === 'true' || val === 'TRUE') return true;
  if (val === false || val === 'false' || val === 'FALSE') return false;
  return fallback;
}

function readNotificationPrefs(db, memberId) {
  var defaults = { enabled: true, friend_activity: true, kudos: true, comments: true };
  if (!db.readRows) return defaults;
  var rows;
  try {
    rows = db.readRows('notification_prefs');
  } catch (e) {
    return defaults;
  }
  if (!rows) return defaults;
  var found = rows.filter(function (row) {
    return cellText(row[0]) === memberId;
  })[0];
  if (!found) return defaults;
  return {
    enabled: asBool(found[1], true),
    friend_activity: asBool(found[2], true),
    kudos: asBool(found[3], true),
    comments: asBool(found[4], true),
  };
}

function shouldNotify(db, recipientId, type) {
  var prefs = readNotificationPrefs(db, recipientId);
  return Boolean(prefs.enabled && prefs[type]);
}

function recordNotification(deps, recipientId, actorId, type, workoutId, message) {
  try {
    if (!recipientId || recipientId === actorId || !shouldNotify(deps.db, recipientId, type)) return false;
    deps.db.ensureTab('notifications', TABS.notifications);
    appendWithRoom(deps.db, 'notifications', [[
      asText(deps.newId()),
      asText(recipientId),
      asText(actorId),
      asText(type),
      asText(workoutId),
      asText(String(message).slice(0, 200)),
      'false',
      asText(new Date(deps.nowMs()).toISOString()),
    ]]); return true;
  } catch (e) {
    // Notification errors must never break core writes.
    return false; }
}
function isValidPushEndpoint(value) {
  if (typeof value !== 'string') return false;
  var trimmed = value.trim();
  if (!trimmed || trimmed.length > 2048) return false;
  if (trimmed.indexOf('https://') !== 0) return false;
  if (/\s/.test(trimmed)) return false;
  return true;
}

function readPushSubscriptionsForUser(db, userId) {
  var rows = [];
  try {
    rows = db.readRows('push_subscriptions');
  } catch (e) {
    return [];
  }
  var out = [];
  for (var i = 0; i < rows.length; i++) {
    var r = rows[i];
    if (cellText(r[0]) === userId) {
      out.push({
        user_id: cellText(r[0]),
        endpoint: cellText(r[1]),
        p256dh: cellText(r[2]),
        auth: cellText(r[3]),
        user_agent: cellText(r[4]),
        created_at: cellText(r[5]),
        updated_at: cellText(r[6]),
      });
    }
  }
  return out;
}

function dispatchWebPushNotifications(deps, userIds, payload) {
  try {
    var workerUrl = typeof deps.pushWorkerUrl === 'string' ? deps.pushWorkerUrl.trim() : '';
    var secret = typeof deps.pushDispatchSecret === 'string' ? deps.pushDispatchSecret.trim() : '';
    if (!workerUrl || !secret || typeof deps.fetchPush !== 'function') return { dispatched: 0, gonePruned: 0 };
    if (!Array.isArray(userIds) || userIds.length === 0) return { dispatched: 0, gonePruned: 0 };

    var seen = {};
    var subscriptions = [];
    for (var i = 0; i < userIds.length; i++) {
      var uid = cellText(userIds[i]);
      if (!uid || seen[uid]) continue;
      seen[uid] = true;
      var userSubs = readPushSubscriptionsForUser(deps.db, uid);
      for (var j = 0; j < userSubs.length; j++) {
        var s = userSubs[j];
        if (isValidPushEndpoint(s.endpoint) && s.p256dh && s.auth) {
          subscriptions.push({ endpoint: s.endpoint, p256dh: s.p256dh, auth: s.auth });
        }
      }
    }
    if (subscriptions.length === 0) return { dispatched: 0, gonePruned: 0 };

    var dispatchUrl = workerUrl.replace(/\/+$/, '');
    if (!/\/push$/i.test(dispatchUrl)) dispatchUrl += '/push';

    var res = deps.fetchPush(dispatchUrl, secret, {
      subscriptions: subscriptions,
      payload: payload,
    });
    var gonePruned = 0;
    if (res && res.status >= 200 && res.status < 300 && typeof res.body === 'string') {
      var data = JSON.parse(res.body);
      if (data && Array.isArray(data.goneEndpoints) && data.goneEndpoints.length > 0) {
        var goneSet = {};
        for (var k = 0; k < data.goneEndpoints.length; k++) {
          if (typeof data.goneEndpoints[k] === 'string' && data.goneEndpoints[k]) {
            goneSet[data.goneEndpoints[k]] = true;
          }
        }
        deps.db.deleteRows('push_subscriptions', function (row) {
          return Boolean(goneSet[cellText(row[1])]);
        });
        deps.flush();
        gonePruned = Object.keys(goneSet).length;
      }
    }
    return { dispatched: subscriptions.length, gonePruned: gonePruned };
  } catch (e) {
    // Web Push errors must never break core workout, kudos, or comment writes.
    return { dispatched: 0, gonePruned: 0 };
  }
}

// The member for this Google account: the row with its google_sub, or else the one row with its email and
// no google_sub yet (trust on first use). Null when none, or when it is not clear which (fail closed).
function findMember(members, caller) {
  // A row with no email is paused by the owner: it lets nobody in.
  var bySub = members.filter(function (m) {
    return m.email && m.sub === caller.sub;
  });
  if (bySub.length > 0) return bySub.length === 1 && bySub[0].idOk ? bySub[0] : null;
  var byEmail = members.filter(function (m) {
    return m.email && m.email === caller.email;
  });
  return byEmail.length === 1 && !byEmail[0].sub && byEmail[0].idOk ? byEmail[0] : null;
}

// Maps the token's sub → members.google_sub → user_id. The first sign-in records the Google account id,
// and a missing user_id is made then. Returns { members, me } (members read once per request), or null.
function checkMemberAccount(caller, deps) {
  var members = readMembers(deps.db);
  var me = findMember(members, caller);
  if (!me) return null;
  if (me.sub && me.userId) return { members: members, me: me };
  return deps.lock.withLock(function () {
    var fresh = readMembers(deps.db);
    var row = findMember(fresh, caller);
    if (!row) return null;
    if (!row.sub) {
      deps.db.setCell('members', row.row, MEMBER.sub, asText(caller.sub));
      row.sub = caller.sub;
    }
    if (!row.userId) {
      row.userId = deps.newId();
      deps.db.setCell('members', row.row, MEMBER.userId, asText(row.userId));
    }
    deps.flush();
    return { members: fresh, me: row };
  });
}

// ---- The request ----

function verifyMcpToken(token, deps) {
  if (typeof token !== 'string' || token.indexOf(MCP_TOKEN_PREFIX) !== 0 || token.length < 16 || token.length > 256) {
    return { status: 'unauthenticated' };
  }
  if (!deps.sha256Hex) return { status: 'unauthenticated' };
  var tokenHash = deps.sha256Hex(token);
  deps.db.ensureTab('mcp_tokens', TABS.mcp_tokens);
  var rows = deps.db.readRows('mcp_tokens');
  var nowMs = deps.nowMs();
  for (var i = 0; i < rows.length; i++) {
    var row = rows[i];
    var storedHash = cellText(row[MCP_TOKEN.tokenHash]).trim();
    if (!storedHash || !constantTimeEqual(storedHash, tokenHash)) continue;
    if (cellText(row[MCP_TOKEN.revokedAt]).trim()) return { status: 'unauthenticated' };
    var expiresMs = Date.parse(cellText(row[MCP_TOKEN.expiresAt]).trim());
    if (!(nowMs < expiresMs)) return { status: 'unauthenticated' };
    var scopes = cellText(row[MCP_TOKEN.scopes]).trim();
    if (MCP_SCOPES.indexOf(scopes) === -1) return { status: 'unauthenticated' };
    var userId = cellText(row[MCP_TOKEN.userId]).trim();
    if (!UUID.test(userId)) return { status: 'unauthenticated' };
    var members = readMembers(deps.db);
    var me = members.filter(function (m) {
      return m.userId === userId && m.email && m.idOk;
    })[0];
    if (!me) return { status: 'not_member' };
    if (deps.db.setCell) {
      deps.db.setCell('mcp_tokens', i, MCP_TOKEN.lastUsedAt, asText(new Date(nowMs).toISOString()));
    }
    return {
      status: 'ok',
      caller: {
        me: me,
        members: members,
        sub: me.sub || 'mcp:' + me.userId,
        email: me.email,
        mcpScopes: scopes,
      },
    };
  }
  return { status: 'unauthenticated' };
}

function handleRequest(body, deps) {
  try {
    if (!deps.clientId || !deps.db) return fail('not_configured');
    if (!body || typeof body !== 'object' || Array.isArray(body)) return fail('bad_request');

    var actionName = typeof body.action === 'string' ? body.action : '';
    var action = actionName ? ACTIONS.get(actionName) : undefined;

    if (typeof body.idToken === 'string' && body.idToken.indexOf(MCP_TOKEN_PREFIX) === 0) {
      var mcp = verifyMcpToken(body.idToken, deps);
      if (mcp.status !== 'ok') return fail(mcp.status);
      if (!action) return fail('unknown_action');
      if (MCP_MANAGEMENT_ACTIONS.indexOf(actionName) !== -1) return fail('forbidden');
      if (MCP_READ_ACTIONS.indexOf(actionName) === -1 && MCP_WRITE_ACTIONS.indexOf(actionName) === -1) {
        return fail('forbidden');
      }
      if (mcp.caller.mcpScopes === 'read' && MCP_WRITE_ACTIONS.indexOf(actionName) !== -1) {
        return fail('forbidden');
      }
      return action(body, mcp.caller, deps);
    }

    var caller = verifyCallerToken(body.idToken, deps);
    if (!caller) return fail('unauthenticated');

    var account = checkMemberAccount(caller, deps);
    if (!account) return fail('not_member');

    if (!action) return fail('unknown_action');
    return action(body, { me: account.me, members: account.members, sub: caller.sub, email: caller.email }, deps);
  } catch (e) {
    // Never return or log details: they could include data or the token.
    return fail('server_error');
  }
}

var ACTIONS = new Map([
  [
    'whoami',
    function (body, caller, deps) {
      var res = { displayName: caller.me.name };
      if (!caller.mcpScopes && deps.sessionSecret && deps.hmacSha256Base64Url && deps.encodeBase64Url) {
        var session = issueSessionToken({ sub: caller.sub, email: caller.email }, deps);
        res.sessionToken = session.token;
        res.sessionExpiresAt = session.expiresAt;
      }
      return ok(res);
    },
  ],
  [
    'exercises',
    function (body, caller, deps) {
      return ok({
        exercises: readExercisesCached(deps).map(exerciseJson),
      });
    },
  ],
  [
    'addExercise',
    function (body, caller, deps) {
      var exercise = validateExercise(body.exercise);
      if (!exercise) return fail('bad_request');
      return deps.lock.withLock(function () {
        var catalog = readExercises(deps.db);
        // A retry of the same id gives back what was stored; the same id for anything else is refused.
        var sameId = catalog.filter(function (e) {
          return e.id === exercise.id;
        })[0];
        if (sameId) {
          if (sameId.category !== exercise.category || normaliseName(sameId.name) !== exercise.name) return fail('conflict');
          return ok({ exercise: exerciseJson(sameId) });
        }
        // Another id with the same name (English or Japanese) in the category, ignoring case
        // and spaces: the existing one, so ベンチプレス finds Bench press instead of duplicating it.
        var sameName = catalog.filter(function (e) {
          return e.category === exercise.category && exerciseNameKeys(e).some(function (key) { return exerciseNameKeys(exercise).indexOf(key) !== -1; });
        })[0];
        if (sameName) return ok({ exercise: exerciseJson(sameName) });
        if (deps.db.readRows('exercises').length >= LIMITS.catalog) return fail('bad_request');
        deps.db.ensureTab('exercises', TABS.exercises);
        appendWithRoom(deps.db, 'exercises', [
          [asText(exercise.id), asText(exercise.category), asText(exercise.name), asText(caller.me.userId), asText(new Date(deps.nowMs()).toISOString()), asText(exercise.name_ja)],
        ]);
        deps.flush();
        invalidateExercisesCache(deps);
        return ok({ exercise: exerciseJson(exercise) });
      });
    },
  ],
  [
    'saveWorkout',
    function (body, caller, deps) {
      var validated = collectWorkoutIssues(body.workout, deps.nowMs());
      if (!validated.workout) return badRequest(validated.issues);
      var workout = validated.workout;
      // Parse voice notes into structured sets before taking the lock so network I/O never blocks other writers.
      var aiParsed = [];
      if (workout.voice_notes.length > 0 && deps.geminiApiKey && deps.fetchGemini) {
        var initialCatalog = readExercisesCached(deps);
        aiParsed = parseVoiceNotesWithGemini(workout.voice_notes, initialCatalog, deps);
      }
      return deps.lock.withLock(function () {
        var existing = deps.db.readRows('workouts').filter(function (row) {
          return cellText(row[WORKOUT.id]) === workout.id;
        })[0];
        if (existing) {
          // A retry of the caller's own save writes nothing; another member's id is refused.
          return cellText(existing[WORKOUT.userId]) === caller.me.userId ? ok({ saved: false }) : fail('conflict');
        }
        var catalog = readExercisesCached(deps);
        var known = new Set(
          catalog.map(function (e) {
            return e.id;
          }),
        );
        var unknownIssues = findUnknownExerciseIssues(workout.sets, known, 'sets');
        if (unknownIssues.length > 0) return badRequest(unknownIssues);
        var allSets = workout.sets.slice();
        if (aiParsed.length > 0 && allSets.length < LIMITS.sets) {
          var resolved = resolveParsedSets(aiParsed, catalog, caller.me.userId, allSets.length, deps);
          allSets = allSets.concat(resolved);
        }
        ['workouts', 'sets', 'voice_notes'].forEach(function (tab) {
          deps.db.ensureTab(tab, TABS[tab]);
        });
        // Rows with no workouts row are left from a save that was interrupted; they are not this Workout's.
        var ofThisWorkout = function (row) {
          return cellText(row[1]) === workout.id;
        };
        deps.db.deleteRows('sets', ofThisWorkout);
        deps.db.deleteRows('voice_notes', ofThisWorkout);
        // Sets and voice notes first, the workouts row last: a workouts row means "fully saved".
        if (allSets.length > 0) {
          appendWithRoom(
            deps.db,
            'sets',
            allSets.map(function (s) {
              return [asText(deps.newId()), asText(workout.id), asText(s.exercise_id), s.position, s.reps, s.weight_kg];
            }),
          );
        }
        if (workout.voice_notes.length > 0) {
          appendWithRoom(
            deps.db,
            'voice_notes',
            workout.voice_notes.map(function (n) {
              return [asText(deps.newId()), asText(workout.id), asText(n.text), asText(n.created_at)];
            }),
          );
        }
        deps.flush();
        appendWithRoom(deps.db, 'workouts', [[asText(workout.id), asText(caller.me.userId), asText(workout.started_at), asText(workout.finished_at), asText(workout.date)]]);
        deps.flush();
        try {
          var activePet = readActivePetForUser(deps.db, caller.me.userId);
          if (activePet) {
            deps.db.ensureTab('partner_progress', TABS.partner_progress);
            var progMap = readPartnerProgressMap(deps.db, caller.me.userId);
            var existingProg = progMap[activePet.species];
            var nextXp = (existingProg ? existingProg.xp : 0) + petWorkoutXp(allSets.length);
            var nextSkin = existingProg ? existingProg.active_skin : 'classic';
            upsertPartnerProgressRow(deps.db, caller.me.userId, activePet.species, nextXp, nextSkin, new Date(deps.nowMs()).toISOString());
            deps.flush();
          }
        } catch (e) {
          // Partner progress errors must never break workout saves.
        }
        var notified = false;
        var notifiedUserIds = [];
        caller.members.forEach(function (m) {
          if (m.email && m.userId && m.idOk && m.userId !== caller.me.userId) {
            var added = recordNotification(deps, m.userId, caller.me.userId, 'friend_activity', workout.id, caller.me.name + ' logged a workout');
            if (added) {
              notified = true;
              notifiedUserIds.push(m.userId);
            }
          }
        });
        if (notified) deps.flush();
        if (notifiedUserIds.length > 0) {
          dispatchWebPushNotifications(deps, notifiedUserIds, {
            title: 'Roku Pack',
            body: caller.me.name + ' logged a workout',
            type: 'friend_activity',
            url: '/',
          });
        }
        return ok({ saved: true });
      });
    },
  ],
  [
    'convertVoiceNotes',
    function (body, caller, deps) {
      if (typeof body.workoutId !== 'string' || !UUID.test(body.workoutId)) return fail('bad_request');
      var workoutId = body.workoutId;
      if (!findOwnWorkout(deps.db, workoutId, caller.me.userId)) return fail('not_found');
      return ok({ converted: convertWorkoutVoiceNotes(workoutId, caller.me.userId, deps) });
    },
  ],
  [
    'deleteWorkout',
    function (body, caller, deps) {
      if (typeof body.workoutId !== 'string' || !UUID.test(body.workoutId)) return fail('bad_request');
      var workoutId = body.workoutId;
      return deps.lock.withLock(function () {
        if (!findOwnWorkout(deps.db, workoutId, caller.me.userId)) return fail('not_found');
        var ofThisWorkout = function (row) {
          return cellText(row[1]) === workoutId;
        };
        deps.db.deleteRows('sets', ofThisWorkout);
        deps.db.deleteRows('voice_notes', ofThisWorkout);
        deps.db.deleteRows('kudos', function (row) {
          return cellText(row[0]) === workoutId;
        });
        deps.db.deleteRows('comments', ofThisWorkout);
        deps.db.deleteRows('workouts', function (row) {
          return cellText(row[WORKOUT.id]) === workoutId;
        });
        deps.flush();
        return ok({ deleted: true });
      });
    },
  ],
  [
    'updateWorkoutSets',
    function (body, caller, deps) {
      if (typeof body.workoutId !== 'string' || !UUID.test(body.workoutId)) {
        return badRequest([{ field: 'workoutId', reason: 'invalid_uuid', detail: 'invalid workoutId' }]);
      }
      var setCheck = collectSetIssues(body.sets, 'sets');
      if (!setCheck.sets) return badRequest(setCheck.issues);
      var sets = setCheck.sets;
      var workoutId = body.workoutId;
      return deps.lock.withLock(function () {
        if (!findOwnWorkout(deps.db, workoutId, caller.me.userId)) return fail('not_found');
        var known = new Set(
          readExercisesCached(deps).map(function (e) {
            return e.id;
          }),
        );
        var unknownSetIssues = findUnknownExerciseIssues(sets, known, 'sets');
        if (unknownSetIssues.length > 0) return badRequest(unknownSetIssues);
        deps.db.ensureTab('sets', TABS.sets);
        deps.db.deleteRows('sets', function (row) {
          return cellText(row[1]) === workoutId;
        });
        if (sets.length > 0) {
          appendWithRoom(
            deps.db,
            'sets',
            sets.map(function (s) {
              return [asText(deps.newId()), asText(workoutId), asText(s.exercise_id), s.position, s.reps, s.weight_kg];
            }),
          );
        }
        deps.flush();
        return ok({ updated: true });
      });
    },
  ],
  [
    'history',
    function (body, caller, deps) {
      var own = deps.db.readRows('workouts').filter(function (row) {
        return cellText(row[WORKOUT.userId]) === caller.me.userId;
      });
      return ok({
        workouts: workoutCards(deps.db, own.map(workoutFromRow).sort(newestFirst), caller, deps).map(function (c) {
          return c.card;
        }),
      });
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

      // Only Workouts of current members (not paused); by display name, never by email or user_id.
      var memberByUserId = activeMemberMap(caller.members);
      var posts = deps.db
        .readRows('workouts')
        .filter(function (row) {
          return memberByUserId.has(cellText(row[WORKOUT.userId]));
        })
        .map(workoutFromRow)
        .sort(newestFirst);
      if (cursor) {
        posts = posts.filter(function (p) {
          return newestFirst(p, cursor) > 0;
        });
      }

      var page = posts.slice(0, limit);
      var authorPetByUserId = memberPetsMap(deps.db, memberByUserId);
      var memberProfiles = {};
      try {
        var profileRows = deps.db.readRows('member_profiles') || [];
        for (var mp = 0; mp < profileRows.length; mp++) {
          var pUid = cellText(profileRows[mp][0]);
          var memberInfo = memberByUserId.get(pUid);
          if (!memberInfo) continue;
          var vis = {};
          try {
            vis = JSON.parse(cellText(profileRows[mp][7]) || '{}');
          } catch (e) {
            vis = {};
          }
          var parsedProfile = sanitizeMemberProfileInput({
            weightKg: cellText(profileRows[mp][1]),
            heightCm: cellText(profileRows[mp][2]),
            ageBracket: cellText(profileRows[mp][3]),
            region: cellText(profileRows[mp][4]),
            bio: cellText(profileRows[mp][5]),
            hobbies: cellText(profileRows[mp][6]),
            visibility: vis,
          });
          var rankingProfile = {};
          if (parsedProfile.visibility.weightKg === 'friends' && parsedProfile.weightKg !== null) {
            rankingProfile.weightKg = parsedProfile.weightKg;
          }
          if (parsedProfile.visibility.ageBracket === 'friends' && parsedProfile.ageBracket) {
            rankingProfile.ageBracket = parsedProfile.ageBracket;
          }
          if (parsedProfile.visibility.region === 'friends' && parsedProfile.region) {
            rankingProfile.region = parsedProfile.region;
          }
          if (Object.keys(rankingProfile).length > 0) {
            memberProfiles[memberInfo.name] = rankingProfile;
          }
        }
      } catch (e) {
        memberProfiles = {};
      }
      var userXpByUser = computeUserXpByUser(deps.db, Array.from(memberByUserId.keys()));
      return ok({
        items: workoutCards(deps.db, page, caller, deps).map(function (c) {
          var item = c.card;
          item.author = memberByUserId.get(c.userId).name;
          item.isYou = c.userId === caller.me.userId;
          if (authorPetByUserId.has(c.userId)) {
            item.authorPet = authorPetByUserId.get(c.userId);
          }
          var uXp = userXpByUser.get(c.userId) || 0;
          item.userXp = uXp;
          item.userLevel = petLevelFromXp(uXp);
          return item;
        }),
        nextCursor: posts.length > limit ? encodeCursor(page[page.length - 1]) : null,
        memberProfiles: memberProfiles,
      });
    },
  ],
  [
    'toggleReaction',
    function (body, caller, deps) {
      if (typeof body.workoutId !== 'string' || !UUID.test(body.workoutId)) return fail('bad_request');
      if (typeof body.emoji !== 'string' || REACTION_EMOJIS.indexOf(body.emoji) === -1) return fail('bad_request');
      var workoutId = body.workoutId;
      var emoji = body.emoji;
      return deps.lock.withLock(function () {
        var target = findActiveWorkout(deps.db, workoutId, caller.members);
        if (!target) return fail('not_found');
        if (target.userId === caller.me.userId) return fail('bad_request');
        deps.db.ensureTab('kudos', TABS.kudos);
        var existing = deps.db.readRows('kudos').filter(function (row) {
          return cellText(row[0]) === workoutId && cellText(row[1]) === caller.me.userId;
        })[0];
        deps.db.deleteRows('kudos', function (row) {
          return cellText(row[0]) === workoutId && cellText(row[1]) === caller.me.userId;
        });
        if (existing && cellText(existing[2]) === emoji) {
          deps.flush();
          return ok({ active: false, emoji: null });
        }
        appendWithRoom(deps.db, 'kudos', [[asText(workoutId), asText(caller.me.userId), asText(emoji), asText(new Date(deps.nowMs()).toISOString())]]);
        deps.flush();
        var notifiedKudos = recordNotification(deps, target.userId, caller.me.userId, 'kudos', workoutId, caller.me.name + ' reacted ' + emoji + ' to your workout');
        deps.flush();
        if (notifiedKudos) {
          dispatchWebPushNotifications(deps, [target.userId], {
            title: 'Roku Pack',
            body: caller.me.name + ' reacted ' + emoji + ' to your workout',
            type: 'kudos',
            url: '/',
          });
        }
        return ok({ active: true, emoji: emoji });
      });
    },
  ],
  [
    'addComment',
    function (body, caller, deps) {
      if (typeof body.workoutId !== 'string' || !UUID.test(body.workoutId)) return fail('bad_request');
      if (typeof body.body !== 'string') return fail('bad_request');
      var text = body.body.trim();
      if (!text || text.length > LIMITS.commentChars) return fail('bad_request');
      var workoutId = body.workoutId;
      return deps.lock.withLock(function () {
        var target = findActiveWorkout(deps.db, workoutId, caller.members);
        if (!target) return fail('not_found');
        deps.db.ensureTab('comments', TABS.comments);
        var count = deps.db.readRows('comments').filter(function (row) {
          return cellText(row[1]) === workoutId;
        }).length;
        if (count >= LIMITS.commentsPerWorkout) return fail('bad_request');
        var commentId = deps.newId();
        var createdAt = new Date(deps.nowMs()).toISOString();
        appendWithRoom(deps.db, 'comments', [[asText(commentId), asText(workoutId), asText(caller.me.userId), asText(text), asText(createdAt)]]);
        deps.flush();
        var notifiedComment = recordNotification(deps, target.userId, caller.me.userId, 'comments', workoutId, caller.me.name + ' commented on your workout');
        deps.flush();
        if (notifiedComment) {
          dispatchWebPushNotifications(deps, [target.userId], {
            title: 'Roku Pack',
            body: caller.me.name + ' commented on your workout',
            type: 'comments',
            url: '/',
          });
        }
        return ok({
          comment: {
            id: commentId,
            workout_id: workoutId,
            author: caller.me.name,
            isYou: true,
            body: text,
            created_at: createdAt,
          },
        });
      });
    },
  ],
  [
    'deleteComment',
    function (body, caller, deps) {
      if (typeof body.commentId !== 'string' || !UUID.test(body.commentId)) return fail('bad_request');
      var commentId = body.commentId;
      return deps.lock.withLock(function () {
        var existing = deps.db.readRows('comments').filter(function (row) {
          return cellText(row[0]) === commentId;
        })[0];
        if (!existing) return fail('not_found');
        var workoutId = cellText(existing[1]);
        var authorId = cellText(existing[2]);
        var isAuthor = authorId === caller.me.userId;
        var isWorkoutOwner = !!findOwnWorkout(deps.db, workoutId, caller.me.userId);
        if (!isAuthor && !isWorkoutOwner) return fail('not_found');
        deps.db.deleteRows('comments', function (row) {
          return cellText(row[0]) === commentId;
        });
        deps.flush();
        return ok({ deleted: true });
      });
    },
  ],
  [
    'listNotifications',
    function (body, caller, deps) {
      var rows = [];
      try {
        rows = deps.db.readRows('notifications') || [];
      } catch (e) {
        rows = [];
      }
      var namesById = new Map();
      caller.members.forEach(function (m) {
        if (m.userId) namesById.set(m.userId, m.name || 'Friend');
      });
      var unreadCount = 0;
      var mine = [];
      rows.forEach(function (row) {
        if (cellText(row[1]) !== caller.me.userId) return;
        var read = asBool(row[6], false);
        if (!read) unreadCount += 1;
        var actorId = cellText(row[2]);
        mine.push({
          id: cellText(row[0]),
          actor_id: actorId,
          actor_name: namesById.get(actorId) || 'Friend',
          type: cellText(row[3]),
          workout_id: cellText(row[4]),
          message: cellText(row[5]),
          read: read,
          created_at: cellText(row[7]),
        });
      });
      mine.sort(function (a, b) {
        return a.created_at < b.created_at ? 1 : a.created_at > b.created_at ? -1 : 0;
      });
      return ok({
        notifications: mine.slice(0, MAX_NOTIFICATIONS_RETURN),
        unread_count: unreadCount,
      });
    },
  ],
  [
    'markNotificationsRead',
    function (body, caller, deps) {
      var ids = null;
      if (body.ids !== undefined && body.ids !== null) {
        if (!Array.isArray(body.ids)) return fail('bad_request');
        for (var i = 0; i < body.ids.length; i += 1) {
          if (typeof body.ids[i] !== 'string' || !UUID.test(body.ids[i])) return fail('bad_request');
        }
        ids = body.ids;
      }
      var all = body.all === true;
      return deps.lock.withLock(function () {
        deps.db.ensureTab('notifications', TABS.notifications);
        var rows = deps.db.readRows('notifications') || [];
        var toUpdate = rows.filter(function (row) {
          if (cellText(row[1]) !== caller.me.userId) return false;
          if (asBool(row[6], false)) return false;
          return all || !ids || ids.indexOf(cellText(row[0])) !== -1;
        });
        if (toUpdate.length > 0) {
          var updateIds = toUpdate.map(function (row) {
            return cellText(row[0]);
          });
          deps.db.deleteRows('notifications', function (row) {
            return updateIds.indexOf(cellText(row[0])) !== -1;
          });
          var updatedRows = toUpdate.map(function (row) {
            return [
              asText(row[0]),
              asText(row[1]),
              asText(row[2]),
              asText(row[3]),
              asText(row[4]),
              asText(row[5]),
              'true',
              asText(row[7]),
            ];
          });
          appendWithRoom(deps.db, 'notifications', updatedRows);
          deps.flush();
        }
        return ok({ updated: toUpdate.length });
      });
    },
  ],
  [
    'getNotificationPrefs',
    function (body, caller, deps) {
      return ok({ prefs: readNotificationPrefs(deps.db, caller.me.userId) });
    },
  ],
  [
    'updateNotificationPrefs',
    function (body, caller, deps) {
      var enabled = body.enabled;
      var friendActivity = body.friend_activity;
      var kudos = body.kudos;
      var comments = body.comments;
      if (
        typeof enabled !== 'boolean' ||
        typeof friendActivity !== 'boolean' ||
        typeof kudos !== 'boolean' ||
        typeof comments !== 'boolean'
      ) {
        return fail('bad_request');
      }
      return deps.lock.withLock(function () {
        deps.db.ensureTab('notification_prefs', TABS.notification_prefs);
        deps.db.deleteRows('notification_prefs', function (row) {
          return cellText(row[0]) === caller.me.userId;
        });
        appendWithRoom(deps.db, 'notification_prefs', [[
          asText(caller.me.userId),
          String(enabled),
          String(friendActivity),
          String(kudos),
          String(comments),
          asText(new Date(deps.nowMs()).toISOString()),
        ]]);
        deps.flush();
        return ok({
          prefs: {
            enabled: enabled,
            friend_activity: friendActivity,
            kudos: kudos,
            comments: comments,
          },
        });
      });
    },
  ],
  ['getPushSubscriptionStatus', function (body, caller, deps) {
    var mine = readPushSubscriptionsForUser(deps.db, caller.me.userId);
    return ok({
      subscribed: mine.length > 0,
      count: mine.length,
      endpoints: mine.map(function (s) { return s.endpoint; }),
    });
  }],
  ['savePushSubscription', function (body, caller, deps) {
    if (!isValidPushEndpoint(body.endpoint)) return fail('bad_request');
    if (typeof body.p256dh !== 'string' || !body.p256dh.trim() || body.p256dh.trim().length > 256) return fail('bad_request');
    if (typeof body.auth !== 'string' || !body.auth.trim() || body.auth.trim().length > 128) return fail('bad_request');
    var endpoint = body.endpoint.trim();
    var p256dh = body.p256dh.trim();
    var auth = body.auth.trim();
    var userAgent = typeof body.user_agent === 'string' ? body.user_agent.trim().slice(0, 256) : '';
    var now = new Date(deps.nowMs()).toISOString();

    var count = deps.lock.withLock(function () {
      deps.db.ensureTab('push_subscriptions', TABS.push_subscriptions);
      var rows = deps.db.readRows('push_subscriptions');
      var toDelete = [];
      var createdAt = now;
      var userCount = 0;
      for (var i = 0; i < rows.length; i++) {
        var rowUserId = cellText(rows[i][0]);
        var rowEndpoint = cellText(rows[i][1]);
        if (rowUserId === caller.me.userId) {
          if (rowEndpoint === endpoint) {
            toDelete.push(i + 2);
            if (cellText(rows[i][5])) createdAt = cellText(rows[i][5]);
          } else {
            userCount++;
          }
        }
      }
      if (toDelete.length > 0) deps.db.deleteRows('push_subscriptions', function (row) { return cellText(row[0]) === caller.me.userId && cellText(row[1]) === endpoint; });
      appendWithRoom(deps.db, 'push_subscriptions', [[
        caller.me.userId,
        endpoint,
        p256dh,
        auth,
        userAgent,
        createdAt,
        now,
      ]]);
      deps.flush();
      return userCount + 1;
    });

    return ok({ subscribed: true, count: count });
  }],
  ['removePushSubscription', function (body, caller, deps) {
    var hasEndpoint = body.endpoint !== undefined && body.endpoint !== null && body.endpoint !== '';
    if (hasEndpoint && typeof body.endpoint !== 'string') return fail('bad_request');
    var targetEndpoint = hasEndpoint ? body.endpoint.trim() : '';

    var outcome = deps.lock.withLock(function () {
      var rows;
      try {
        rows = deps.db.readRows('push_subscriptions');
      } catch (e) {
        return { removed: 0, count: 0 };
      }
      var toDelete = [];
      var remaining = 0;
      for (var i = 0; i < rows.length; i++) {
        if (cellText(rows[i][0]) === caller.me.userId) {
          if (!hasEndpoint || cellText(rows[i][1]) === targetEndpoint) {
            toDelete.push(i + 2);
          } else {
            remaining++;
          }
        }
      }
      if (toDelete.length > 0) {
        deps.db.deleteRows('push_subscriptions', function (row) { return cellText(row[0]) === caller.me.userId && (!hasEndpoint || cellText(row[1]) === targetEndpoint); });
        deps.flush();
      }
      return { removed: toDelete.length, count: remaining };
    });

    return ok({ removed: outcome.removed, subscribed: outcome.count > 0, count: outcome.count });
  }],
  
  [
    'getPet',
    function (_body, caller, deps) {
      deps.db.ensureTab('pets', TABS.pets);
      var activePet = readActivePetForUser(deps.db, caller.me.userId);
      if (activePet) {
        var prog = readPartnerProgressMap(deps.db, caller.me.userId)[activePet.species];
        var skin = prog ? prog.active_skin : 'classic';
        return ok({ pet: { species: activePet.species, name: activePet.name, skin: skin } });
      }
      return ok({ pet: null });
    },
  ],
  [
    'getPartnerProgress',
    function (_body, caller, deps) {
      var progress = seedActivePartnerProgressIfNeeded(deps, caller.me.userId);
      var userXp = computeUserXpByUser(deps.db, [caller.me.userId]).get(caller.me.userId) || 0;
      return ok({ progress: progress, userXp: userXp, userLevel: petLevelFromXp(userXp) });
    },
  ],
  [
    'setPartnerSkin',
    function (body, caller, deps) {
      var species = typeof body.species === 'string' ? body.species.trim() : '';
      var skin = typeof body.skin === 'string' ? body.skin.trim() : '';
      if (PET_SPECIES.indexOf(species) === -1 || PARTNER_SKIN_IDS.indexOf(skin) === -1) {
        return fail('bad_request');
      }
      return deps.lock.withLock(function () {
        deps.db.ensureTab('partner_progress', TABS.partner_progress);
        var map = seedActivePartnerProgressIfNeeded(deps, caller.me.userId);
        var current = map[species] || { species: species, xp: 0, active_skin: 'classic' };
        var requiredXp = PARTNER_SKINS[skin];
        if (current.xp < requiredXp) {
          return fail('forbidden');
        }
        upsertPartnerProgressRow(
          deps.db,
          caller.me.userId,
          species,
          current.xp,
          skin,
          new Date(deps.nowMs()).toISOString(),
        );
        deps.flush();
        return ok({ species: species, xp: current.xp, active_skin: skin });
      });
    },
  ],
  [
    'savePet',
    function (body, caller, deps) {
      var species = typeof body.species === 'string' ? body.species.trim() : '';
      var name = typeof body.name === 'string' ? body.name.trim() : '';
      if (PET_SPECIES.indexOf(species) === -1 || name.length < 1 || name.length > LIMITS.petNameChars) {
        return fail('bad_request');
      }
      return deps.lock.withLock(function () {
        deps.db.ensureTab('pets', TABS.pets);
        deps.db.deleteRows('pets', function (row) {
          return cellText(row[0]) === caller.me.userId;
        });
        appendWithRoom(deps.db, 'pets', [[
          asText(caller.me.userId),
          asText(species),
          asText(name),
          asText(new Date(deps.nowMs()).toISOString()),
        ]]);
        deps.flush();
        return ok({ pet: { species: species, name: name } });
      });
    },
  ],
  [
    'createMcpToken',
    function (body, caller, deps) {
      if (caller.mcpScopes) return fail('forbidden');
      var label = typeof body.label === 'string' ? body.label.trim() : '';
      var scopes = typeof body.scopes === 'string' ? body.scopes.trim() : '';
      if (label.length < 1 || label.length > MCP_TOKEN_LABEL_CHARS) return fail('bad_request');
      if (MCP_SCOPES.indexOf(scopes) === -1) return fail('bad_request');
      return deps.lock.withLock(function () {
        deps.db.ensureTab('mcp_tokens', TABS.mcp_tokens);
        var nowMs = deps.nowMs();
        var activeCount = deps.db.readRows('mcp_tokens').filter(function (row) {
          if (cellText(row[MCP_TOKEN.userId]).trim() !== caller.me.userId) return false;
          if (cellText(row[MCP_TOKEN.revokedAt]).trim()) return false;
          var expiresMs = Date.parse(cellText(row[MCP_TOKEN.expiresAt]).trim());
          return nowMs < expiresMs;
        }).length;
        if (activeCount >= MCP_TOKEN_MAX_ACTIVE) return fail('bad_request');
        var id = deps.newId();
        var token = MCP_TOKEN_PREFIX + deps.newId().replace(/-/g, '') + deps.newId().replace(/-/g, '');
        var tokenHash = deps.sha256Hex(token);
        var createdAt = new Date(nowMs).toISOString();
        var expiresAt = new Date(nowMs + MCP_TOKEN_TTL_MS).toISOString();
        appendWithRoom(deps.db, 'mcp_tokens', [[
          asText(id),
          asText(caller.me.userId),
          asText(label),
          asText(tokenHash),
          asText(scopes),
          asText(createdAt),
          asText(expiresAt),
          '',
          '',
        ]]);
        deps.flush();
        return ok({
          token: token,
          record: {
            id: id,
            label: label,
            scopes: scopes,
            created_at: createdAt,
            expires_at: expiresAt,
          },
        });
      });
    },
  ],
  [
    'listMcpTokens',
    function (_body, caller, deps) {
      if (caller.mcpScopes) return fail('forbidden');
      deps.db.ensureTab('mcp_tokens', TABS.mcp_tokens);
      var tokens = deps.db.readRows('mcp_tokens')
        .filter(function (row) {
          return cellText(row[MCP_TOKEN.userId]).trim() === caller.me.userId && !cellText(row[MCP_TOKEN.revokedAt]).trim();
        })
        .map(function (row) {
          return {
            id: cellText(row[MCP_TOKEN.id]).trim(),
            label: cellText(row[MCP_TOKEN.label]),
            scopes: cellText(row[MCP_TOKEN.scopes]).trim(),
            created_at: cellText(row[MCP_TOKEN.createdAt]).trim(),
            expires_at: cellText(row[MCP_TOKEN.expiresAt]).trim(),
            last_used_at: cellText(row[MCP_TOKEN.lastUsedAt]).trim() || null,
          };
        });
      return ok({ tokens: tokens });
    },
  ],
  [
    'revokeMcpToken',
    function (body, caller, deps) {
      if (caller.mcpScopes) return fail('forbidden');
      var tokenId = typeof body.tokenId === 'string' ? body.tokenId.trim() : '';
      if (!UUID.test(tokenId)) return fail('bad_request');
      return deps.lock.withLock(function () {
        deps.db.ensureTab('mcp_tokens', TABS.mcp_tokens);
        var rows = deps.db.readRows('mcp_tokens');
        for (var i = 0; i < rows.length; i++) {
          if (cellText(rows[i][MCP_TOKEN.id]).trim() !== tokenId) continue;
          if (cellText(rows[i][MCP_TOKEN.userId]).trim() !== caller.me.userId) return fail('forbidden');
          if (!cellText(rows[i][MCP_TOKEN.revokedAt]).trim()) {
            deps.db.setCell('mcp_tokens', i, MCP_TOKEN.revokedAt, asText(new Date(deps.nowMs()).toISOString()));
            deps.flush();
          }
          return ok({ revoked: true, id: tokenId });
        }
        return fail('not_found');
      });
    },
  ],
  ['getBadgeUnlocks', function (_body, caller, deps) { return ok({ unlocks: readUserBadgeUnlocks(deps.db, caller.me.userId) }); }],
  ['syncBadgeUnlocks', function (body, caller, deps) { var rawBadges = body.badges === undefined ? [] : body.badges; var rawCompanions = body.companions === undefined ? [] : body.companions; if (!Array.isArray(rawBadges) || !Array.isArray(rawCompanions)) return fail('bad_request'); var validBadges = []; for (var i = 0; i < rawBadges.length; i++) { if (typeof rawBadges[i] !== 'string' || BADGE_IDS.indexOf(rawBadges[i]) === -1) return fail('bad_request'); if (validBadges.indexOf(rawBadges[i]) === -1) validBadges.push(rawBadges[i]); } var validCompanions = []; for (var j = 0; j < rawCompanions.length; j++) { if (typeof rawCompanions[j] !== 'string' || COMPANION_IDS.indexOf(rawCompanions[j]) === -1) return fail('bad_request'); if (validCompanions.indexOf(rawCompanions[j]) === -1) validCompanions.push(rawCompanions[j]); } return deps.lock.withLock(function () { var current = readUserBadgeUnlocks(deps.db, caller.me.userId); var nowIso = new Date(deps.nowMs()).toISOString(); var toAppend = []; for (var b = 0; b < validBadges.length; b++) { var bId = validBadges[b]; if (!current.badges[bId]) { current.badges[bId] = nowIso; toAppend.push([asText(caller.me.userId), asText('badge'), asText(bId), asText(nowIso)]); } } for (var c = 0; c < validCompanions.length; c++) { var cId = validCompanions[c]; if (!current.companions[cId]) { current.companions[cId] = nowIso; toAppend.push([asText(caller.me.userId), asText('companion'), asText(cId), asText(nowIso)]); } } if (toAppend.length > 0) { appendWithRoom(deps.db, 'badge_unlocks', toAppend); deps.flush(); } return ok({ unlocks: current }); }); }],
  ['getMemberProfile', function (body, caller, deps) { var requestedId = typeof body.userId === 'string' && body.userId.trim() ? body.userId.trim() : caller.me.userId; if (requestedId === caller.me.userId) { var own = readMemberProfileRow(deps.db, caller.me.userId); return ok({ profile: projectVisibleMemberProfile(own, true), isSelf: true, displayName: caller.me.name }); } var active = activeMemberMap(caller.members).get(requestedId); if (!active) return fail('not_found'); var target = readMemberProfileRow(deps.db, requestedId); return ok({ profile: projectVisibleMemberProfile(target, false), isSelf: false, displayName: active.name }); }],
  ['updateMyProfile', function (body, caller, deps) { var raw = body.profile && typeof body.profile === 'object' ? body.profile : body; if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return fail('bad_request'); var rawDisplayName = body.displayName !== undefined ? body.displayName : raw.displayName; var hasDisplayName = rawDisplayName !== undefined; var nextDisplayName = caller.me.name; if (hasDisplayName) { var checkedName = sanitizeDisplayName(rawDisplayName); if (!checkedName.valid) return fail('bad_request'); nextDisplayName = checkedName.value; } var clean = sanitizeMemberProfileInput(raw); return deps.lock.withLock(function () { if (hasDisplayName) { var memberRows = deps.db.readRows('members'); var existingRow = null; for (var i = 0; i < memberRows.length; i++) { if (cellText(memberRows[i][MEMBER.userId]) === caller.me.userId) { existingRow = memberRows[i]; break; } } if (existingRow) { var updatedRow = existingRow.slice(); updatedRow[MEMBER.name] = asText(nextDisplayName); deps.db.deleteRows('members', function (row) { return cellText(row[MEMBER.userId]) === caller.me.userId; }); appendWithRoom(deps.db, 'members', [updatedRow]); } } deps.db.ensureTab('member_profiles', TABS.member_profiles); deps.db.deleteRows('member_profiles', function (row) { return cellText(row[0]) === caller.me.userId; }); appendWithRoom(deps.db, 'member_profiles', [[asText(caller.me.userId), asText(clean.weightKg === null ? '' : String(clean.weightKg)), asText(clean.heightCm === null ? '' : String(clean.heightCm)), asText(clean.ageBracket), asText(clean.region), asText(clean.bio), asText(clean.hobbies), asText(JSON.stringify(clean.visibility)), asText(new Date(deps.nowMs()).toISOString())]]); deps.flush(); return ok({ profile: clean, displayName: hasDisplayName ? nextDisplayName : caller.me.name }); }); }],
  ['getCommunityState', function (_body, caller, deps) {
    var state = readCommunityStateForUser(deps.db, caller.me.userId);
    var memberByUserId = activeMemberMap(caller.members);
    state.following = mapUserIdsToNames(state.followingIds, memberByUserId);
    state.followers = mapUserIdsToNames(state.followerIds, memberByUserId);
    return ok({ state: state });
  }],
  ['toggleFollow', function (body, caller, deps) {
    var rawTarget = typeof body.targetUserId === 'string' ? body.targetUserId.trim() : '';
    if (!rawTarget) return fail('bad_request');
    var targetId = resolveActiveMemberId(caller.members, rawTarget);
    if (targetId === caller.me.userId || rawTarget === caller.me.userId) return fail('bad_request');
    if (!targetId) return fail('not_found');
    var followResult = deps.lock.withLock(function () {
      deps.db.ensureTab('follows', TABS.follows);
      var rows = deps.db.readRows('follows');
      var existed = false;
      for (var i = 0; i < rows.length; i++) {
        if (cellText(rows[i][0]) === caller.me.userId && cellText(rows[i][1]) === targetId) {
          existed = true;
          break;
        }
      }
      var notifiedFollow = false;
      if (existed) {
        deps.db.deleteRows('follows', function (row) {
          return cellText(row[0]) === caller.me.userId && cellText(row[1]) === targetId;
        });
      } else {
        appendWithRoom(deps.db, 'follows', [[asText(caller.me.userId), asText(targetId), asText(new Date(deps.nowMs()).toISOString())]]);
        notifiedFollow = recordNotification(deps, targetId, caller.me.userId, 'friend_activity', '', caller.me.name + ' started following you');
      }
      deps.flush();
      var followSets = readFollowSets(deps.db, caller.me.userId);
      var memberByUserId = activeMemberMap(caller.members);
      return {
        notifiedFollow: notifiedFollow,
        response: ok({
          following: !existed,
          followingIds: followSets.followingIds,
          followerIds: followSets.followerIds,
          followingNames: mapUserIdsToNames(followSets.followingIds, memberByUserId),
          followerNames: mapUserIdsToNames(followSets.followerIds, memberByUserId),
        }),
      };
    });
    if (followResult.notifiedFollow) {
      dispatchWebPushNotifications(deps, [targetId], {
        title: 'Roku Pack',
        body: caller.me.name + ' started following you',
        url: '/activity',
        type: 'friend_activity',
      });
    }
    return followResult.response;
  }],
  ['createGymGroup', function (body, caller, deps) { var name = typeof body.name === 'string' ? body.name.trim().slice(0, COMMUNITY_LIMITS.groupNameChars) : ''; var rawMembers = Array.isArray(body.memberIds) ? body.memberIds : []; if (!name || rawMembers.length === 0) return fail('bad_request'); var uniqueMembers = {}; for (var i = 0; i < rawMembers.length; i++) { if (typeof rawMembers[i] !== 'string' || !rawMembers[i].trim()) return fail('bad_request'); uniqueMembers[rawMembers[i].trim()] = true; } var memberIds = Object.keys(uniqueMembers).sort(); return deps.lock.withLock(function () { var mutuals = mutualFriendMap(deps.db, caller.me.userId); for (var m = 0; m < memberIds.length; m++) { if (!mutuals[memberIds[m]]) return fail('mutual_required'); } deps.db.ensureTab('groups', TABS.groups); deps.db.ensureTab('group_members', TABS.group_members); var nowIso = new Date(deps.nowMs()).toISOString(); var groupId = 'grp-' + deps.nowMs() + '-' + (deps.db.readRows('groups').length + 1); appendWithRoom(deps.db, 'groups', [[asText(groupId), asText(name), asText(caller.me.userId), asText(nowIso)]]); var toAppend = memberIds.map(function (uid) { return [asText(groupId), asText(uid), asText(nowIso)]; }); appendWithRoom(deps.db, 'group_members', toAppend); deps.flush(); return ok({ group: { id: groupId, name: name, memberIds: memberIds, createdBy: caller.me.userId, createdAt: nowIso } }); }); }],
  ['addGroupMember', function (body, caller, deps) { var groupId = typeof body.groupId === 'string' ? body.groupId.trim() : ''; var memberId = typeof body.memberId === 'string' ? body.memberId.trim() : ''; if (!groupId || !memberId) return fail('bad_request'); return deps.lock.withLock(function () { var state = readCommunityStateForUser(deps.db, caller.me.userId); var group = null; for (var i = 0; i < state.groups.length; i++) { if (state.groups[i].id === groupId) { group = state.groups[i]; break; } } if (!group) return fail('not_found'); if (!mutualFriendMap(deps.db, caller.me.userId)[memberId]) return fail('mutual_required'); if (group.memberIds.indexOf(memberId) === -1) { appendWithRoom(deps.db, 'group_members', [[asText(groupId), asText(memberId), asText(new Date(deps.nowMs()).toISOString())]]); deps.flush(); group.memberIds.push(memberId); group.memberIds.sort(); } return ok({ group: group }); }); }],
  ['removeGroupMember', function (body, caller, deps) { var groupId = typeof body.groupId === 'string' ? body.groupId.trim() : ''; var memberId = typeof body.memberId === 'string' ? body.memberId.trim() : ''; if (!groupId || !memberId) return fail('bad_request'); return deps.lock.withLock(function () { var state = readCommunityStateForUser(deps.db, caller.me.userId); var group = null; for (var i = 0; i < state.groups.length; i++) { if (state.groups[i].id === groupId) { group = state.groups[i]; break; } } if (!group) return fail('not_found'); if (group.createdBy !== caller.me.userId && memberId !== caller.me.userId) return fail('forbidden'); deps.db.deleteRows('group_members', function (row) { return cellText(row[0]) === groupId && cellText(row[1]) === memberId; }); deps.flush(); group.memberIds = group.memberIds.filter(function (id) { return id !== memberId; }); return ok({ group: group }); }); }],
  ['scheduleGroupSession', function (body, caller, deps) { var groupId = typeof body.groupId === 'string' ? body.groupId.trim() : ''; var title = typeof body.title === 'string' ? body.title.trim().slice(0, COMMUNITY_LIMITS.sessionTitleChars) : ''; var date = typeof body.date === 'string' ? body.date.trim() : ''; var time = typeof body.time === 'string' ? body.time.trim() : ''; var location = typeof body.location === 'string' ? body.location.trim().slice(0, COMMUNITY_LIMITS.sessionLocationChars) : ''; if (!groupId || !title || !date || !time) return fail('bad_request'); return deps.lock.withLock(function () { var state = readCommunityStateForUser(deps.db, caller.me.userId); var found = false; for (var i = 0; i < state.groups.length; i++) { if (state.groups[i].id === groupId) { found = true; break; } } if (!found) return fail('not_found'); deps.db.ensureTab('group_sessions', TABS.group_sessions); var nowIso = new Date(deps.nowMs()).toISOString(); var sessionId = 'ses-' + deps.nowMs() + '-' + (deps.db.readRows('group_sessions').length + 1); var rsvps = {}; rsvps[caller.me.userId] = 'going'; appendWithRoom(deps.db, 'group_sessions', [[ asText(sessionId), asText(groupId), asText(title), asText(date), asText(time), asText(location), asText(caller.me.userId), asText(JSON.stringify(rsvps)), asText(nowIso) ]]); deps.flush(); return ok({ session: { id: sessionId, groupId: groupId, title: title, date: date, time: time, location: location, createdBy: caller.me.userId, rsvps: rsvps, createdAt: nowIso } }); }); }],
  ['setSessionRsvp', function (body, caller, deps) { var sessionId = typeof body.sessionId === 'string' ? body.sessionId.trim() : ''; var status = typeof body.status === 'string' ? body.status.trim() : ''; if (!sessionId || RSVP_STATUSES.indexOf(status) === -1) return fail('bad_request'); return deps.lock.withLock(function () { var state = readCommunityStateForUser(deps.db, caller.me.userId); var session = null; for (var i = 0; i < state.sessions.length; i++) { if (state.sessions[i].id === sessionId) { session = state.sessions[i]; break; } } if (!session) return fail('not_found'); session.rsvps[caller.me.userId] = status; deps.db.deleteRows('group_sessions', function (row) { return cellText(row[0]) === sessionId; }); appendWithRoom(deps.db, 'group_sessions', [[ asText(session.id), asText(session.groupId), asText(session.title), asText(session.date), asText(session.time), asText(session.location), asText(session.createdBy), asText(JSON.stringify(session.rsvps)), asText(session.createdAt) ]]); deps.flush(); return ok({ session: session }); }); }],
  [
    'getCommunitiesState',
    function (_body, caller, deps) {
      var raw = readCommunitiesStateRaw(deps.db);
      var communities = raw.communities.filter(function (c) { return canAccessClosedOrPublic(c, caller.me.userId); });
      var events = raw.events.filter(function (e) { return canAccessClosedOrPublic(e, caller.me.userId); });
      return ok({ state: { communities: communities, events: events } });
    },
  ],
  [
    'createCommunity',
    function (body, caller, deps) {
      var name = typeof body.name === 'string' ? body.name.trim().slice(0, OPEN_COMMUNITY_LIMITS.nameChars) : '';
      var description = typeof body.description === 'string' ? body.description.trim().slice(0, OPEN_COMMUNITY_LIMITS.descChars) : '';
      var visibility = body.visibility === 'closed' ? 'closed' : 'public';
      var invitedIds = Array.isArray(body.invitedIds) ? parseStringListJson(JSON.stringify(body.invitedIds)) : [];
      if (!name) return fail('bad_request');
      return deps.lock.withLock(function () {
        deps.db.ensureTab('communities', TABS.communities);
        var nowIso = new Date(deps.nowMs()).toISOString();
        var id = 'com-' + deps.nowMs() + '-' + (deps.db.readRows('communities').length + 1);
        var community = { id: id, name: name, description: description, visibility: visibility, hostId: caller.me.userId, memberIds: [caller.me.userId], invitedIds: invitedIds, createdAt: nowIso };
        writeCommunityRow(deps.db, community);
        deps.flush();
        return ok({ community: community });
      });
    },
  ],
  [
    'joinCommunity',
    function (body, caller, deps) {
      var communityId = typeof body.communityId === 'string' ? body.communityId.trim() : '';
      if (!communityId) return fail('bad_request');
      return deps.lock.withLock(function () {
        var raw = readCommunitiesStateRaw(deps.db);
        var target = null;
        for (var i = 0; i < raw.communities.length; i++) {
          if (raw.communities[i].id === communityId) { target = raw.communities[i]; break; }
        }
        if (!target) return fail('not_found');
        if (!canAccessClosedOrPublic(target, caller.me.userId)) return fail('forbidden');
        if (target.memberIds.indexOf(caller.me.userId) === -1) {
          target.memberIds.push(caller.me.userId);
          target.memberIds.sort();
          writeCommunityRow(deps.db, target);
          deps.flush();
        }
        return ok({ community: target });
      });
    },
  ],
  [
    'leaveCommunity',
    function (body, caller, deps) {
      var communityId = typeof body.communityId === 'string' ? body.communityId.trim() : '';
      if (!communityId) return fail('bad_request');
      return deps.lock.withLock(function () {
        var raw = readCommunitiesStateRaw(deps.db);
        var target = null;
        for (var i = 0; i < raw.communities.length; i++) {
          if (raw.communities[i].id === communityId) { target = raw.communities[i]; break; }
        }
        if (!target) return fail('not_found');
        if (target.hostId === caller.me.userId) return fail('bad_request');
        target.memberIds = target.memberIds.filter(function (id) { return id !== caller.me.userId; });
        writeCommunityRow(deps.db, target);
        deps.flush();
        return ok({ community: target });
      });
    },
  ],
  [
    'inviteToCommunityEvent',
    function (body, caller, deps) {
      var eventId = typeof body.eventId === 'string' ? body.eventId.trim() : '';
      var inviteeId = typeof body.inviteeId === 'string' ? body.inviteeId.trim() : '';
      if (!eventId || !inviteeId) return fail('bad_request');
      if (!activeMemberMap(caller.members).get(inviteeId)) return fail('not_found');
      return deps.lock.withLock(function () {
        var raw = readCommunitiesStateRaw(deps.db);
        var target = null;
        for (var i = 0; i < raw.events.length; i++) {
          if (raw.events[i].id === eventId) { target = raw.events[i]; break; }
        }
        if (!target) return fail('not_found');
        if (target.hostId !== caller.me.userId) return fail('forbidden');
        if (target.invitedIds.indexOf(inviteeId) === -1) {
          target.invitedIds.push(inviteeId);
          target.invitedIds.sort();
          writeCommunityEventRow(deps.db, target);
          deps.flush();
        }
        return ok({ event: target });
      });
    },
  ],
  [
    'createCommunityEvent',
    function (body, caller, deps) {
      var communityId = typeof body.communityId === 'string' ? body.communityId.trim() : '';
      var title = typeof body.title === 'string' ? body.title.trim().slice(0, OPEN_COMMUNITY_LIMITS.eventTitleChars) : '';
      var description = typeof body.description === 'string' ? body.description.trim().slice(0, OPEN_COMMUNITY_LIMITS.descChars) : '';
      var date = typeof body.date === 'string' ? body.date.trim() : '';
      var time = typeof body.time === 'string' ? body.time.trim() : '';
      var location = typeof body.location === 'string' ? body.location.trim().slice(0, OPEN_COMMUNITY_LIMITS.eventLocationChars) : '';
      var visibility = body.visibility === 'closed' ? 'closed' : 'public';
      var invitedIds = Array.isArray(body.invitedIds) ? parseStringListJson(JSON.stringify(body.invitedIds)) : [];
      if (!communityId || !title || !date || !time) return fail('bad_request');
      return deps.lock.withLock(function () {
        var raw = readCommunitiesStateRaw(deps.db);
        var found = false;
        for (var i = 0; i < raw.communities.length; i++) {
          if (raw.communities[i].id === communityId) { found = true; break; }
        }
        if (!found) return fail('not_found');
        var nowIso = new Date(deps.nowMs()).toISOString();
        var id = 'evt-' + deps.nowMs() + '-' + (deps.db.readRows('community_events').length + 1);
        var rsvps = {};
        rsvps[caller.me.userId] = 'going';
        var evt = { id: id, communityId: communityId, title: title, description: description, date: date, time: time, location: location, visibility: visibility, hostId: caller.me.userId, invitedIds: invitedIds, rsvps: rsvps, createdAt: nowIso };
        writeCommunityEventRow(deps.db, evt);
        deps.flush();
        return ok({ event: evt });
      });
    },
  ],
  [
    'rsvpCommunityEvent',
    function (body, caller, deps) {
      var eventId = typeof body.eventId === 'string' ? body.eventId.trim() : '';
      var status = typeof body.status === 'string' ? body.status.trim() : '';
      if (!eventId || RSVP_STATUSES.indexOf(status) === -1) return fail('bad_request');
      return deps.lock.withLock(function () {
        var raw = readCommunitiesStateRaw(deps.db);
        var target = null;
        for (var i = 0; i < raw.events.length; i++) {
          if (raw.events[i].id === eventId) { target = raw.events[i]; break; }
        }
        if (!target) return fail('not_found');
        if (target.visibility === 'closed' && target.hostId !== caller.me.userId && target.invitedIds.indexOf(caller.me.userId) === -1) {
          return fail('forbidden');
        }
        target.rsvps[caller.me.userId] = status;
        writeCommunityEventRow(deps.db, target);
        deps.flush();
        return ok({ event: target });
      });
    },
  ],
  [
    'listTrainingPlans',
    function (_body, caller, deps) {
      deps.db.ensureTab('training_plans', TABS.training_plans);
      var plans = readTrainingPlansForUser(deps.db, caller.me.userId);
      return ok({ plans: plans });
    },
  ],
  [
    'createTrainingPlan',
    function (body, caller, deps) {
      if (typeof body.title !== 'string') return fail('bad_request');
      var title = body.title.trim();
      if (!title || title.length > TRAINING_PLAN_LIMITS.titleChars) return fail('bad_request');
      var notes = '';
      if (body.notes !== undefined && body.notes !== null) {
        if (typeof body.notes !== 'string') return fail('bad_request');
        notes = body.notes.trim();
        if (notes.length > TRAINING_PLAN_LIMITS.notesChars) return fail('bad_request');
      }
      var source = caller.mcpScopes ? 'ai' : 'manual';
      if (body.source !== undefined && body.source !== null && body.source !== '') {
        if (typeof body.source !== 'string' || TRAINING_PLAN_SOURCES.indexOf(body.source) === -1) return fail('bad_request');
        source = body.source;
      }
      return deps.lock.withLock(function () {
        var catalog = readExercisesCached(deps);
        var exercises = validatePlanExercises(body.exercises, catalog);
        if (!exercises) return fail('bad_request');
        deps.db.ensureTab('training_plans', TABS.training_plans);
        var existingCount = deps.db.readRows('training_plans').filter(function (row) {
          return cellText(row[TRAINING_PLAN.userId]) === caller.me.userId;
        }).length;
        if (existingCount >= TRAINING_PLAN_LIMITS.maxPlans) return fail('bad_request');
        var nowIso = new Date(deps.nowMs()).toISOString();
        var plan = {
          id: deps.newId(),
          title: title,
          notes: notes,
          exercises: exercises,
          source: source,
          created_at: nowIso,
          updated_at: nowIso,
        };
        appendWithRoom(deps.db, 'training_plans', [[
          asText(plan.id),
          asText(caller.me.userId),
          asText(plan.title),
          asText(plan.notes),
          asText(JSON.stringify(plan.exercises)),
          asText(plan.source),
          asText(plan.created_at),
          asText(plan.updated_at),
        ]]);
        deps.flush();
        return ok({ plan: plan });
      });
    },
  ],
  [
    'updateTrainingPlan',
    function (body, caller, deps) {
      if (typeof body.planId !== 'string' || !UUID.test(body.planId)) return fail('bad_request');
      var planId = body.planId;
      var hasTitle = body.title !== undefined;
      var hasNotes = body.notes !== undefined;
      var hasExercises = body.exercises !== undefined;
      var nextTitle = null;
      if (hasTitle) {
        if (typeof body.title !== 'string') return fail('bad_request');
        nextTitle = body.title.trim();
        if (!nextTitle || nextTitle.length > TRAINING_PLAN_LIMITS.titleChars) return fail('bad_request');
      }
      var nextNotes = null;
      if (hasNotes) {
        if (body.notes === null) nextNotes = '';
        else if (typeof body.notes === 'string') {
          nextNotes = body.notes.trim();
          if (nextNotes.length > TRAINING_PLAN_LIMITS.notesChars) return fail('bad_request');
        } else {
          return fail('bad_request');
        }
      }
      return deps.lock.withLock(function () {
        deps.db.ensureTab('training_plans', TABS.training_plans);
        var rows = deps.db.readRows('training_plans');
        var found = rows.filter(function (row) {
          return cellText(row[TRAINING_PLAN.id]) === planId && cellText(row[TRAINING_PLAN.userId]) === caller.me.userId;
        })[0];
        if (!found) return fail('not_found');
        var current = trainingPlanFromRow(found);
        var exercises = current.exercises;
        if (hasExercises) {
          var catalog = readExercisesCached(deps);
          var validated = validatePlanExercises(body.exercises, catalog);
          if (!validated) return fail('bad_request');
          exercises = validated;
        }
        var updated = {
          id: current.id,
          title: hasTitle ? nextTitle : current.title,
          notes: hasNotes ? nextNotes : current.notes,
          exercises: exercises,
          source: current.source,
          created_at: current.created_at,
          updated_at: new Date(deps.nowMs()).toISOString(),
        };
        deps.db.deleteRows('training_plans', function (row) {
          return cellText(row[TRAINING_PLAN.id]) === planId && cellText(row[TRAINING_PLAN.userId]) === caller.me.userId;
        });
        appendWithRoom(deps.db, 'training_plans', [[
          asText(updated.id),
          asText(caller.me.userId),
          asText(updated.title),
          asText(updated.notes),
          asText(JSON.stringify(updated.exercises)),
          asText(updated.source),
          asText(updated.created_at),
          asText(updated.updated_at),
        ]]);
        deps.flush();
        return ok({ plan: updated });
      });
    },
  ],
  [
    'deleteTrainingPlan',
    function (body, caller, deps) {
      if (typeof body.planId !== 'string' || !UUID.test(body.planId)) return fail('bad_request');
      var planId = body.planId;
      return deps.lock.withLock(function () {
        deps.db.ensureTab('training_plans', TABS.training_plans);
        var found = deps.db.readRows('training_plans').filter(function (row) {
          return cellText(row[TRAINING_PLAN.id]) === planId && cellText(row[TRAINING_PLAN.userId]) === caller.me.userId;
        })[0];
        if (!found) return fail('not_found');
        deps.db.deleteRows('training_plans', function (row) {
          return cellText(row[TRAINING_PLAN.id]) === planId && cellText(row[TRAINING_PLAN.userId]) === caller.me.userId;
        });
        deps.flush();
        return ok({ deleted: true });
      });
    },
  ],
]);
function trainingPlanFromRow(row) {
  var exercises = [];
  try {
    var parsed = JSON.parse(cellText(row[TRAINING_PLAN.exercisesJson]) || '[]');
    if (Array.isArray(parsed)) exercises = parsed;
  } catch (e) {
    exercises = [];
  }
  var source = cellText(row[TRAINING_PLAN.source]) === 'ai' ? 'ai' : 'manual';
  return {
    id: cellText(row[TRAINING_PLAN.id]),
    title: cellText(row[TRAINING_PLAN.title]),
    notes: cellText(row[TRAINING_PLAN.notes]),
    exercises: exercises,
    source: source,
    created_at: cellText(row[TRAINING_PLAN.createdAt]),
    updated_at: cellText(row[TRAINING_PLAN.updatedAt]),
  };
}

function readTrainingPlansForUser(db, userId) {
  return db
    .readRows('training_plans')
    .filter(function (row) {
      return cellText(row[TRAINING_PLAN.userId]) === userId;
    })
    .map(trainingPlanFromRow)
    .sort(function (a, b) {
      return a.updated_at < b.updated_at ? 1 : a.updated_at > b.updated_at ? -1 : 0;
    });
}

function validatePlanExercises(rawExercises, catalog) {
  if (!Array.isArray(rawExercises) || rawExercises.length < 1 || rawExercises.length > TRAINING_PLAN_LIMITS.maxExercises) {
    return null;
  }
  var byId = new Map();
  var byKey = new Map();
  (catalog || []).forEach(function (ex) {
    byId.set(ex.id, ex);
    exerciseNameKeys(ex).forEach(function (k) {
      if (!byKey.has(k)) byKey.set(k, ex);
    });
  });
  var out = [];
  for (var i = 0; i < rawExercises.length; i++) {
    var item = rawExercises[i];
    if (!item || typeof item !== 'object' || Array.isArray(item)) return null;
    var ex = null;
    if (typeof item.exercise_id === 'string' && item.exercise_id.trim()) {
      ex = byId.get(item.exercise_id.trim()) || null;
    }
    if (!ex && typeof item.exercise === 'string' && item.exercise.trim()) {
      var key = nameKey(normaliseName(item.exercise));
      if (key) ex = byKey.get(key) || null;
    }
    if (!ex) return null;
    if (!isWhole(item.target_sets, 1, TRAINING_PLAN_LIMITS.targetSets)) return null;
    if (!isWhole(item.target_reps, 1, TRAINING_PLAN_LIMITS.targetReps)) return null;
    var weightKg = 0;
    if (item.target_weight_kg !== undefined && item.target_weight_kg !== null) {
      if (
        typeof item.target_weight_kg !== 'number' ||
        !isFinite(item.target_weight_kg) ||
        item.target_weight_kg < 0 ||
        item.target_weight_kg > TRAINING_PLAN_LIMITS.targetWeightKg
      ) {
        return null;
      }
      weightKg = Math.round(item.target_weight_kg * 10) / 10;
    }
    var notes = '';
    if (item.notes !== undefined && item.notes !== null) {
      if (typeof item.notes !== 'string') return null;
      notes = item.notes.trim();
      if (notes.length > TRAINING_PLAN_LIMITS.exerciseNotesChars) return null;
    }
    out.push({
      exercise_id: ex.id,
      exercise: ex.name,
      exercise_ja: ex.name_ja || '',
      category: ex.category,
      target_sets: item.target_sets,
      target_reps: item.target_reps,
      target_weight_kg: weightKg,
      notes: notes,
    });
  }
  return out;
}
function readUserBadgeUnlocks(db, userId) { db.ensureTab('badge_unlocks', TABS.badge_unlocks); var rows = db.readRows('badge_unlocks'); var badges = {}; var companions = {}; for (var i = 0; i < rows.length; i++) { if (cellText(rows[i][0]) !== userId) continue; var kind = cellText(rows[i][1]); var itemId = cellText(rows[i][2]); var unlockedAt = cellText(rows[i][3]); if (kind === 'badge' && BADGE_IDS.indexOf(itemId) !== -1 && !badges[itemId]) { badges[itemId] = unlockedAt; } else if (kind === 'companion' && COMPANION_IDS.indexOf(itemId) !== -1 && !companions[itemId]) { companions[itemId] = unlockedAt; } } return { badges: badges, companions: companions }; }
function defaultProfileVisibility() { return { weightKg: 'private', heightCm: 'private', ageBracket: 'private', region: 'private', bio: 'private', hobbies: 'private' }; } function normalizeProfileVisibility(raw) { var src = raw && typeof raw === 'object' ? raw : {}; return { weightKg: src.weightKg === 'friends' ? 'friends' : 'private', heightCm: src.heightCm === 'friends' ? 'friends' : 'private', ageBracket: src.ageBracket === 'friends' ? 'friends' : 'private', region: src.region === 'friends' ? 'friends' : 'private', bio: src.bio === 'friends' ? 'friends' : 'private', hobbies: src.hobbies === 'friends' ? 'friends' : 'private' }; } function parseProfileNumber(raw, max) { if (raw === null || raw === undefined) return null; if (typeof raw === 'string' && raw.trim() === '') return null; var num = typeof raw === 'number' ? raw : Number(raw); if (!Number.isFinite(num) || num <= 0 || num > max) return null; return Math.round(num * 10) / 10; } var MAX_DISPLAY_NAME_CHARS = 40; function sanitizeDisplayName(raw) { if (typeof raw !== 'string') return { valid: false, reason: 'invalid_type' }; var cleaned = raw.replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim(); if (!cleaned) return { valid: false, reason: 'empty' }; if (cleaned.length > MAX_DISPLAY_NAME_CHARS) return { valid: false, reason: 'too_long' }; return { valid: true, value: cleaned }; } function sanitizeMemberProfileInput(raw) { var src = raw && typeof raw === 'object' ? raw : {}; var ageBracket = typeof src.ageBracket === 'string' && PROFILE_AGE_BRACKETS.indexOf(src.ageBracket) !== -1 ? src.ageBracket : ''; return { weightKg: parseProfileNumber(src.weightKg, PROFILE_LIMITS.weightKg), heightCm: parseProfileNumber(src.heightCm, PROFILE_LIMITS.heightCm), ageBracket: ageBracket, region: typeof src.region === 'string' ? src.region.trim().slice(0, PROFILE_LIMITS.regionChars) : '', bio: typeof src.bio === 'string' ? src.bio.trim().slice(0, PROFILE_LIMITS.bioChars) : '', hobbies: typeof src.hobbies === 'string' ? src.hobbies.trim().slice(0, PROFILE_LIMITS.hobbiesChars) : '', visibility: normalizeProfileVisibility(src.visibility) }; } function readMemberProfileRow(db, userId) { db.ensureTab('member_profiles', TABS.member_profiles); var rows = db.readRows('member_profiles'); for (var i = 0; i < rows.length; i++) { if (cellText(rows[i][0]) !== userId) continue; var vis = {}; try { vis = JSON.parse(cellText(rows[i][7]) || '{}'); } catch (e) { vis = {}; } return sanitizeMemberProfileInput({ weightKg: cellText(rows[i][1]), heightCm: cellText(rows[i][2]), ageBracket: cellText(rows[i][3]), region: cellText(rows[i][4]), bio: cellText(rows[i][5]), hobbies: cellText(rows[i][6]), visibility: vis }); } return { weightKg: null, heightCm: null, ageBracket: '', region: '', bio: '', hobbies: '', visibility: defaultProfileVisibility() }; } function projectVisibleMemberProfile(profile, isSelf) { if (isSelf) return profile; var out = {}; if (profile.visibility.weightKg === 'friends') out.weightKg = profile.weightKg; if (profile.visibility.heightCm === 'friends') out.heightCm = profile.heightCm; if (profile.visibility.ageBracket === 'friends') out.ageBracket = profile.ageBracket; if (profile.visibility.region === 'friends') out.region = profile.region; if (profile.visibility.bio === 'friends') out.bio = profile.bio; if (profile.visibility.hobbies === 'friends') out.hobbies = profile.hobbies; return out; }
function resolveActiveMemberId(members, idOrName) {
  if (typeof idOrName !== 'string') return null;
  var query = idOrName.trim();
  if (!query) return null;
  var byId = activeMemberMap(members);
  if (byId.has(query)) return query;
  var lower = query.toLowerCase();
  var found = null;
  byId.forEach(function (member, uid) {
    if (found) return;
    if (member.name && member.name.trim().toLowerCase() === lower) {
      found = uid;
    }
  });
  return found;
}

function mapUserIdsToNames(ids, memberByUserId) {
  var seen = {};
  (ids || []).forEach(function (id) {
    var member = memberByUserId.get(id);
    if (member && member.name) {
      seen[member.name] = true;
    }
  });
  return Object.keys(seen).sort();
}

function readFollowSets(db, userId) { db.ensureTab('follows', TABS.follows); var rows = db.readRows('follows'); var followingMap = {}; var followerMap = {}; for (var i = 0; i < rows.length; i++) { var followerId = cellText(rows[i][0]); var followingId = cellText(rows[i][1]); if (!followerId || !followingId) continue; if (followerId === userId) followingMap[followingId] = true; if (followingId === userId) followerMap[followerId] = true; } return { followingIds: Object.keys(followingMap).sort(), followerIds: Object.keys(followerMap).sort() }; }
function mutualFriendMap(db, userId) { var sets = readFollowSets(db, userId); var followers = {}; for (var i = 0; i < sets.followerIds.length; i++) followers[sets.followerIds[i]] = true; var mutuals = {}; for (var j = 0; j < sets.followingIds.length; j++) { if (followers[sets.followingIds[j]]) mutuals[sets.followingIds[j]] = true; } return mutuals; }
function readCommunityStateForUser(db, userId) { var followSets = readFollowSets(db, userId); db.ensureTab('groups', TABS.groups); db.ensureTab('group_members', TABS.group_members); db.ensureTab('group_sessions', TABS.group_sessions); var memberRows = db.readRows('group_members'); var membersByGroup = {}; for (var i = 0; i < memberRows.length; i++) { var gid = cellText(memberRows[i][0]); var uid = cellText(memberRows[i][1]); if (!gid || !uid) continue; if (!membersByGroup[gid]) membersByGroup[gid] = {}; membersByGroup[gid][uid] = true; } var groupRows = db.readRows('groups'); var groups = []; var visibleGroupIds = {}; for (var g = 0; g < groupRows.length; g++) { var id = cellText(groupRows[g][0]); var name = cellText(groupRows[g][1]); var createdBy = cellText(groupRows[g][2]); var createdAt = cellText(groupRows[g][3]); if (!id || !name) continue; var memberMap = membersByGroup[id] || {}; if (createdBy !== userId && !memberMap[userId]) continue; visibleGroupIds[id] = true; groups.push({ id: id, name: name, memberIds: Object.keys(memberMap).sort(), createdBy: createdBy, createdAt: createdAt }); } var sessionRows = db.readRows('group_sessions'); var sessions = []; for (var s = 0; s < sessionRows.length; s++) { var sid = cellText(sessionRows[s][0]); var sgid = cellText(sessionRows[s][1]); if (!sid || !visibleGroupIds[sgid]) continue; var rsvps = {}; try { var parsed = JSON.parse(cellText(sessionRows[s][7]) || '{}'); if (parsed && typeof parsed === 'object') { Object.keys(parsed).forEach(function (k) { if (RSVP_STATUSES.indexOf(parsed[k]) !== -1) rsvps[k] = parsed[k]; }); } } catch (e) { rsvps = {}; } sessions.push({ id: sid, groupId: sgid, title: cellText(sessionRows[s][2]), date: cellText(sessionRows[s][3]), time: cellText(sessionRows[s][4]), location: cellText(sessionRows[s][5]), createdBy: cellText(sessionRows[s][6]), rsvps: rsvps, createdAt: cellText(sessionRows[s][8]) }); } return { followingIds: followSets.followingIds, followerIds: followSets.followerIds, groups: groups, sessions: sessions }; }
function parseStringListJson(raw) {
  try {
    var arr = JSON.parse(raw || '[]');
    if (!Array.isArray(arr)) return [];
    var seen = {};
    for (var i = 0; i < arr.length; i++) {
      if (typeof arr[i] === 'string' && arr[i].trim()) seen[arr[i].trim()] = true;
    }
    return Object.keys(seen).sort();
  } catch (e) {
    return [];
  }
}

function readCommunitiesStateRaw(db) {
  db.ensureTab('communities', TABS.communities);
  db.ensureTab('community_events', TABS.community_events);
  var comRows = db.readRows('communities');
  var communities = [];
  for (var i = 0; i < comRows.length; i++) {
    var id = cellText(comRows[i][0]);
    var name = cellText(comRows[i][1]);
    var hostId = cellText(comRows[i][4]);
    if (!id || !name || !hostId) continue;
    var vis = cellText(comRows[i][3]) === 'closed' ? 'closed' : 'public';
    var memberIds = parseStringListJson(cellText(comRows[i][5]));
    if (memberIds.indexOf(hostId) === -1) memberIds.push(hostId);
    memberIds.sort();
    communities.push({
      id: id,
      name: name,
      description: cellText(comRows[i][2]),
      visibility: vis,
      hostId: hostId,
      memberIds: memberIds,
      invitedIds: parseStringListJson(cellText(comRows[i][6])),
      createdAt: cellText(comRows[i][7]),
    });
  }
  var evtRows = db.readRows('community_events');
  var events = [];
  for (var j = 0; j < evtRows.length; j++) {
    var eid = cellText(evtRows[j][0]);
    var cid = cellText(evtRows[j][1]);
    var title = cellText(evtRows[j][2]);
    var ehost = cellText(evtRows[j][8]);
    if (!eid || !cid || !title || !ehost) continue;
    var evis = cellText(evtRows[j][7]) === 'closed' ? 'closed' : 'public';
    var rsvps = {};
    try {
      var parsed = JSON.parse(cellText(evtRows[j][10]) || '{}');
      if (parsed && typeof parsed === 'object') {
        Object.keys(parsed).forEach(function (k) {
          if (RSVP_STATUSES.indexOf(parsed[k]) !== -1) rsvps[k] = parsed[k];
        });
      }
    } catch (e) {
      rsvps = {};
    }
    events.push({
      id: eid,
      communityId: cid,
      title: title,
      description: cellText(evtRows[j][3]),
      date: cellText(evtRows[j][4]),
      time: cellText(evtRows[j][5]),
      location: cellText(evtRows[j][6]),
      visibility: evis,
      hostId: ehost,
      invitedIds: parseStringListJson(cellText(evtRows[j][9])),
      rsvps: rsvps,
      createdAt: cellText(evtRows[j][11]),
    });
  }
  return { communities: communities, events: events };
}

function canAccessClosedOrPublic(entity, userId) {
  if (entity.visibility === 'public') return true;
  return entity.hostId === userId || entity.invitedIds.indexOf(userId) !== -1 || (Array.isArray(entity.memberIds) && entity.memberIds.indexOf(userId) !== -1);
}

function writeCommunityRow(db, c) {
  db.deleteRows('communities', function (row) { return cellText(row[0]) === c.id; });
  appendWithRoom(db, 'communities', [[
    asText(c.id), asText(c.name), asText(c.description), asText(c.visibility),
    asText(c.hostId), asText(JSON.stringify(c.memberIds)), asText(JSON.stringify(c.invitedIds)), asText(c.createdAt),
  ]]);
}

function writeCommunityEventRow(db, e) {
  db.deleteRows('community_events', function (row) { return cellText(row[0]) === e.id; });
  appendWithRoom(db, 'community_events', [[
    asText(e.id), asText(e.communityId), asText(e.title), asText(e.description),
    asText(e.date), asText(e.time), asText(e.location), asText(e.visibility),
    asText(e.hostId), asText(JSON.stringify(e.invitedIds)), asText(JSON.stringify(e.rsvps)), asText(e.createdAt),
  ]]);
}
function petWorkoutXp(setCount) {
  return setCount > 0 ? 50 + Math.min(150, setCount * 5) : 15;
}

function petLevelFromXp(xp) {
  var level = 1;
  var remaining = Math.max(0, Math.floor(xp));
  while (true) {
    var needed = 100 + (level - 1) * 50;
    if (remaining < needed) return level;
    remaining -= needed;
    level += 1;
  }
}

function normalizePartnerSkin(value) {
  return value === 'suit' ? 'suit' : 'classic';
}

function readActivePetForUser(db, userId) {
  var rows = [];
  try {
    rows = db.readRows('pets') || [];
  } catch (e) {
    return null;
  }
  for (var i = 0; i < rows.length; i++) {
    if (cellText(rows[i][0]) === userId) {
      var species = cellText(rows[i][1]);
      var name = cellText(rows[i][2]);
      if (PET_SPECIES.indexOf(species) !== -1 && name) {
        return { species: species, name: name };
      }
    }
  }
  return null;
}

function readPartnerProgressMap(db, userId) {
  var map = {};
  var rows = [];
  try {
    rows = db.readRows('partner_progress') || [];
  } catch (e) {
    return map;
  }
  for (var i = 0; i < rows.length; i++) {
    if (cellText(rows[i][PARTNER_PROGRESS.userId]) !== userId) continue;
    var species = cellText(rows[i][PARTNER_PROGRESS.species]);
    if (PET_SPECIES.indexOf(species) === -1) continue;
    var rawXp = Number(rows[i][PARTNER_PROGRESS.xp]);
    var xp = Number.isFinite(rawXp) && rawXp > 0 ? Math.floor(rawXp) : 0;
    var skin = normalizePartnerSkin(cellText(rows[i][PARTNER_PROGRESS.activeSkin]));
    map[species] = { species: species, xp: xp, active_skin: skin };
  }
  return map;
}

function upsertPartnerProgressRow(db, userId, species, xp, activeSkin, nowIso) {
  db.ensureTab('partner_progress', TABS.partner_progress);
  db.deleteRows('partner_progress', function (row) {
    return cellText(row[PARTNER_PROGRESS.userId]) === userId && cellText(row[PARTNER_PROGRESS.species]) === species;
  });
  appendWithRoom(db, 'partner_progress', [[
    asText(userId),
    asText(species),
    Math.max(0, Math.floor(xp)),
    asText(normalizePartnerSkin(activeSkin)),
    asText(nowIso),
  ]]);
}

function computeHistoricalWorkoutXp(db, userId) {
  var setCountByWorkout = new Map();
  var setRows = [];
  try {
    setRows = db.readRows('sets') || [];
  } catch (e) {
    setRows = [];
  }
  for (var s = 0; s < setRows.length; s++) {
    var wid = cellText(setRows[s][1]);
    setCountByWorkout.set(wid, (setCountByWorkout.get(wid) || 0) + 1);
  }
  var workoutRows = [];
  try {
    workoutRows = db.readRows('workouts') || [];
  } catch (e) {
    workoutRows = [];
  }
  var total = 0;
  for (var w = 0; w < workoutRows.length; w++) {
    if (cellText(workoutRows[w][WORKOUT.userId]) !== userId) continue;
    var workoutId = cellText(workoutRows[w][WORKOUT.id]);
    total += petWorkoutXp(setCountByWorkout.get(workoutId) || 0);
  }
  return total;
}

function seedActivePartnerProgressIfNeeded(deps, userId) {
  deps.db.ensureTab('partner_progress', TABS.partner_progress);
  var map = readPartnerProgressMap(deps.db, userId);
  if (Object.keys(map).length > 0) return map;
  var activePet = readActivePetForUser(deps.db, userId);
  if (!activePet) return map;
  var historicalXp = computeHistoricalWorkoutXp(deps.db, userId);
  var nowIso = new Date(deps.nowMs()).toISOString();
  upsertPartnerProgressRow(deps.db, userId, activePet.species, historicalXp, 'classic', nowIso);
  deps.flush();
  map[activePet.species] = { species: activePet.species, xp: historicalXp, active_skin: 'classic' };
  return map;
}
function computeUserXpByUser(db, userIds) { 
  var idSet = new Set(userIds);
  var xpByUser = new Map();
  if (idSet.size === 0) return xpByUser;
  var setCountByWorkout = new Map();
  var setRows = db.readRows('sets');
  for (var s = 0; s < setRows.length; s++) {
    var wid = cellText(setRows[s][1]);
    setCountByWorkout.set(wid, (setCountByWorkout.get(wid) || 0) + 1);
  }
  var workoutRows = db.readRows('workouts');
  for (var w = 0; w < workoutRows.length; w++) {
    var uid = cellText(workoutRows[w][WORKOUT.userId]);
    if (!idSet.has(uid)) continue;
    var workoutId = cellText(workoutRows[w][WORKOUT.id]);
    var xp = petWorkoutXp(setCountByWorkout.get(workoutId) || 0);
    xpByUser.set(uid, (xpByUser.get(uid) || 0) + xp);
  }
  return xpByUser;
}

function memberPetsMap(db, memberByUserId) {
  var pets = new Map();
  var petRows = db.readRows('pets');
  for (var i = 0; i < petRows.length; i++) {
    var userId = cellText(petRows[i][0]);
    var species = cellText(petRows[i][1]);
    var name = cellText(petRows[i][2]);
    if (memberByUserId.has(userId) && PET_SPECIES.indexOf(species) !== -1 && name) {
      pets.set(userId, { species: species, name: name });
    }
  }
  if (pets.size === 0) return new Map();

  var progressByUser = new Map();
  try {
    var progRows = db.readRows('partner_progress') || [];
    for (var p = 0; p < progRows.length; p++) {
      var pUid = cellText(progRows[p][PARTNER_PROGRESS.userId]);
      if (!pets.has(pUid)) continue;
      var pSpecies = cellText(progRows[p][PARTNER_PROGRESS.species]);
      if (PET_SPECIES.indexOf(pSpecies) === -1) continue;
      var rawXp = Number(progRows[p][PARTNER_PROGRESS.xp]);
      var pXp = Number.isFinite(rawXp) && rawXp > 0 ? Math.floor(rawXp) : 0;
      var pSkin = normalizePartnerSkin(cellText(progRows[p][PARTNER_PROGRESS.activeSkin]));
      if (!progressByUser.has(pUid)) progressByUser.set(pUid, {});
      progressByUser.get(pUid)[pSpecies] = { xp: pXp, active_skin: pSkin };
    }
  } catch (e) {
    progressByUser = new Map();
  }

  var setCountByWorkout = new Map();
  var setRows = db.readRows('sets');
  for (var s = 0; s < setRows.length; s++) {
    var wid = cellText(setRows[s][1]);
    setCountByWorkout.set(wid, (setCountByWorkout.get(wid) || 0) + 1);
  }

  var xpByUser = new Map();
  var workoutRows = db.readRows('workouts');
  for (var w = 0; w < workoutRows.length; w++) {
    var uid = cellText(workoutRows[w][WORKOUT.userId]);
    if (!pets.has(uid)) continue;
    var workoutId = cellText(workoutRows[w][WORKOUT.id]);
    var xp = petWorkoutXp(setCountByWorkout.get(workoutId) || 0);
    xpByUser.set(uid, (xpByUser.get(uid) || 0) + xp);
  }

  var result = new Map();
  pets.forEach(function (pet, uid) {
    var userProg = progressByUser.get(uid);
    var entry = userProg ? userProg[pet.species] : null;
    result.set(uid, {
      species: pet.species,
      name: pet.name,
      level: petLevelFromXp(entry ? entry.xp : (xpByUser.get(uid) || 0)),
      skin: entry ? entry.active_skin : 'classic',
    });
  });
  return result;
}

// Newest start first; ties by id, so paging never repeats or skips a Workout.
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
  var startedAt = cellText(row[WORKOUT.startedAt]);
  return {
    id: cellText(row[WORKOUT.id]),
    userId: cellText(row[WORKOUT.userId]),
    started_at: startedAt,
    finished_at: cellText(row[WORKOUT.finishedAt]),
    date: cellText(row[WORKOUT.date]).slice(0, 10),
    time: Math.max(0, Date.parse(startedAt) || 0),
  };
}

// The catalog, without rows that are not a known category.
function readExercises(db) {
  var exercises = [];
  db.readRows('exercises').forEach(function (row) {
    var id = cellText(row[0]);
    var category = cellText(row[1]);
    // name_ja is column 6, appended later: rows from before it read as ''.
    if (id && CATEGORIES.indexOf(category) !== -1) exercises.push({ id: id, category: category, name: cellText(row[2]), name_ja: cellText(row[5]) });
  });
  return exercises;
}

function readExercisesCached(deps) {
  if (deps && deps.cache && typeof deps.cache.get === 'function') {
    try {
      var cached = deps.cache.get(CATALOG_CACHE_KEY);
      if (cached) {
        var parsed = JSON.parse(cached);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch (e) {
      // Corrupt cache falls back to reading the sheet.
    }
  }
  var list = readExercises(deps.db);
  if (deps && deps.cache && typeof deps.cache.put === 'function') {
    try {
      deps.cache.put(CATALOG_CACHE_KEY, JSON.stringify(list), CATALOG_CACHE_SECONDS);
    } catch (e) {
      // Guard CacheService 100KB value limit so caching never breaks reads.
    }
  }
  return list;
}

function invalidateExercisesCache(deps) {
  if (deps && deps.cache && typeof deps.cache.remove === 'function') {
    try {
      deps.cache.remove(CATALOG_CACHE_KEY);
    } catch (e) {
      // Best-effort invalidation.
    }
  }
}

function activeMemberMap(members) {
  var map = new Map();
  (members || []).forEach(function (member) {
    if (member.email && member.userId && member.idOk) map.set(member.userId, member);
  });
  return map;
}

function findActiveWorkout(db, workoutId, members) {
  var memberByUserId = activeMemberMap(members);
  var existing = db.readRows('workouts').filter(function (row) {
    return cellText(row[WORKOUT.id]) === workoutId;
  })[0];
  if (!existing) return null;
  var userId = cellText(existing[WORKOUT.userId]);
  return memberByUserId.has(userId) ? { row: existing, userId: userId } : null;
}

// The cards of these Workouts, in the same order: sets by position (with the exercise's name), voice notes by
// time, plus kudos and comments. Sets and voice notes with no workouts row are left out.
function workoutCards(db, workouts, caller, deps) {
  var exerciseById = new Map(
    (deps ? readExercisesCached(deps) : readExercises(db)).map(function (e) {
      return [e.id, e];
    }),
  );
  var memberByUserId = activeMemberMap(caller && caller.members);
  var callerUserId = caller && caller.me ? caller.me.userId : '';
  var setsById = new Map();
  var notesById = new Map();
  var kudosById = new Map();
  var commentsById = new Map();
  workouts.forEach(function (w) {
    setsById.set(w.id, []);
    notesById.set(w.id, []);
    kudosById.set(w.id, []);
    commentsById.set(w.id, []);
  });
  db.readRows('sets').forEach(function (row) {
    var list = setsById.get(cellText(row[1]));
    var numbers = [row[3], row[4], row[5]].map(Number);
    if (!list || row[3] === '' || numbers.some(function (n) { return !isFinite(n); })) return;
    var exerciseId = cellText(row[2]);
    var exercise = exerciseById.get(exerciseId);
    list.push({
      exercise_id: exerciseId,
      exercise: exercise ? exercise.name : 'Exercise',
      exercise_ja: exercise ? exercise.name_ja : '',
      category: exercise ? exercise.category : 'other',
      position: numbers[0],
      reps: numbers[1],
      weight_kg: numbers[2],
    });
  });
  db.readRows('voice_notes').forEach(function (row) {
    var list = notesById.get(cellText(row[1]));
    if (list) list.push({ text: cellText(row[2]), created_at: cellText(row[3]) });
  });
  db.readRows('kudos').forEach(function (row) {
    var list = kudosById.get(cellText(row[0]));
    var memberId = cellText(row[1]);
    var emoji = cellText(row[2]);
    var member = memberByUserId.get(memberId);
    if (!list || !member || REACTION_EMOJIS.indexOf(emoji) === -1) return;
    list.push({
      emoji: emoji,
      author: member.name,
      isYou: memberId === callerUserId,
      created_at: cellText(row[3]),
    });
  });
  db.readRows('comments').forEach(function (row) {
    var list = commentsById.get(cellText(row[1]));
    var memberId = cellText(row[2]);
    var member = memberByUserId.get(memberId);
    if (!list || !member) return;
    list.push({
      id: cellText(row[0]),
      workout_id: cellText(row[1]),
      author: member.name,
      isYou: memberId === callerUserId,
      body: cellText(row[3]),
      created_at: cellText(row[4]),
    });
  });
  return workouts.map(function (w) {
    return {
      userId: w.userId,
      card: {
        id: w.id,
        date: w.date,
        started_at: w.started_at,
        finished_at: w.finished_at,
        sets: setsById.get(w.id).sort(function (a, b) {
          return a.position - b.position;
        }),
        voice_notes: notesById.get(w.id).sort(function (a, b) {
          return (Date.parse(a.created_at) || 0) - (Date.parse(b.created_at) || 0);
        }),
        kudos: kudosById.get(w.id).sort(function (a, b) {
          return (Date.parse(a.created_at) || 0) - (Date.parse(b.created_at) || 0);
        }),
        comments: commentsById.get(w.id).sort(function (a, b) {
          return (Date.parse(a.created_at) || 0) - (Date.parse(b.created_at) || 0);
        }),
      },
    };
  });
}

// ---- Checking what the app sends ----

// Sheets refuses writes past a tab's grid, so it grows first. Called under the lock.
function appendWithRoom(db, tab, rows) {
  var missing = db.lastRow(tab) + rows.length - db.maxRowsOf(tab);
  if (missing > 0) db.addRows(tab, missing);
  db.appendRows(tab, rows);
}

function normaliseName(name) {
  return String(name).trim().replace(/\s+/g, ' ');
}

// Names match ignoring case and spaces.
function nameKey(name) {
  return String(name).replace(/\s+/g, '').toLowerCase();
}

// Both names an exercise answers to, for same-name dedupe.
function exerciseNameKeys(exercise) {
  return [exercise.name, exercise.name_ja].filter(Boolean).map(nameKey);
}

// name_ja is sent only when set, so old clients see the shape they always did.
function exerciseJson(exercise) {
  var json = { id: exercise.id, category: exercise.category, name: exercise.name };
  if (exercise.name_ja) json.name_ja = exercise.name_ja;
  return json;
}

function validateExercise(exercise) {
  if (!exercise || typeof exercise !== 'object') return null;
  if (typeof exercise.id !== 'string' || !UUID.test(exercise.id)) return null;
  if (typeof exercise.category !== 'string' || CATEGORIES.indexOf(exercise.category) === -1) return null;
  if (typeof exercise.name !== 'string') return null;
  var name = normaliseName(exercise.name);
  if (!name || name.length > LIMITS.exerciseNameChars) return null;
  // Optional Japanese name; old clients do not send it.
  if (exercise.name_ja !== undefined && typeof exercise.name_ja !== 'string') return null;
  var nameJa = normaliseName(exercise.name_ja || '');
  if (nameJa.length > LIMITS.exerciseNameChars) return null;
  return { id: exercise.id, category: exercise.category, name: name, name_ja: nameJa };
}

// A time string within the allowed range, as ms; or NaN.
function timeIn(value, nowMs) {
  if (typeof value !== 'string' || value.length > 40) return NaN;
  var time = Date.parse(value);
  return isFinite(time) && time >= LIMITS.earliestTime && time <= nowMs + LIMITS.futureMs ? time : NaN;
}

function findOwnWorkout(db, workoutId, userId) {
  var existing = db.readRows('workouts').filter(function (row) {
    return cellText(row[WORKOUT.id]) === workoutId;
  })[0];
  return existing && cellText(existing[WORKOUT.userId]) === userId ? existing : null;
}

function findUnknownExerciseIssues(sets, known, prefix) {
  var issues = [];
  for (var i = 0; i < sets.length; i++) {
    var id = sets[i].exercise_id;
    if (!known.has(id)) {
      issues.push({
        field: prefix + '[' + i + '].exercise_id',
        reason: 'unknown_exercise_id',
        detail: 'unknown exercise_id at ' + prefix + '[' + i + ']: ' + id,
      });
    }
  }
  return issues;
}

function collectSetIssues(rawSets, prefix) {
  var p = prefix || 'sets';
  var issues = [];
  if (!Array.isArray(rawSets)) {
    issues.push({ field: p, reason: 'invalid_type', detail: p + ' must be an array' });
    return { sets: null, issues: issues };
  }
  if (rawSets.length > LIMITS.sets) {
    issues.push({ field: p, reason: 'max_length', detail: p + ' exceeds max length ' + LIMITS.sets });
    return { sets: null, issues: issues };
  }
  var sets = [];
  for (var i = 0; i < rawSets.length; i++) {
    var s = rawSets[i];
    var path = p + '[' + i + ']';
    if (!s || typeof s !== 'object') {
      issues.push({ field: path, reason: 'invalid_type', detail: path + ' must be an object' });
      continue;
    }
    var setOk = true;
    if (typeof s.exercise_id !== 'string' || !UUID.test(s.exercise_id)) {
      issues.push({ field: path + '.exercise_id', reason: 'invalid_uuid', detail: 'invalid exercise_id at ' + path });
      setOk = false;
    }
    if (s.position !== i + 1) {
      issues.push({ field: path + '.position', reason: 'invalid_position', detail: 'invalid position at ' + path + ' (expected ' + (i + 1) + ')' });
      setOk = false;
    }
    if (!isWhole(s.reps, 1, LIMITS.reps)) {
      issues.push({ field: path + '.reps', reason: 'out_of_range', detail: 'reps out of range at ' + path + ' (1-' + LIMITS.reps + ')' });
      setOk = false;
    }
    if (typeof s.weight_kg !== 'number' || !isFinite(s.weight_kg) || s.weight_kg < 0 || s.weight_kg > LIMITS.kg) {
      issues.push({ field: path + '.weight_kg', reason: 'out_of_range', detail: 'weight_kg out of range at ' + path + ' (0-' + LIMITS.kg + ')' });
      setOk = false;
    }
    if (setOk) sets.push({ exercise_id: s.exercise_id, position: s.position, reps: s.reps, weight_kg: s.weight_kg });
  }
  return { sets: issues.length === 0 ? sets : null, issues: issues };
}

function collectWorkoutIssues(workout, nowMs) {
  var issues = [];
  if (!workout || typeof workout !== 'object') {
    issues.push({ field: 'workout', reason: 'invalid_type', detail: 'workout must be an object' });
    return { workout: null, issues: issues };
  }
  if (typeof workout.id !== 'string' || !UUID.test(workout.id)) {
    issues.push({ field: 'workout.id', reason: 'invalid_uuid', detail: 'invalid workout id' });
  }
  if (typeof workout.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(workout.date)) {
    issues.push({ field: 'workout.date', reason: 'invalid_date', detail: 'invalid date (expected YYYY-MM-DD)' });
  }
  var started = timeIn(workout.started_at, nowMs);
  var finished = timeIn(workout.finished_at, nowMs);
  if (!isFinite(started)) {
    issues.push({ field: 'workout.started_at', reason: 'invalid_timestamp', detail: 'invalid started_at timestamp' });
  }
  if (!isFinite(finished)) {
    issues.push({ field: 'workout.finished_at', reason: 'invalid_timestamp', detail: 'invalid finished_at timestamp' });
  } else if (isFinite(started)) {
    if (finished < started) {
      issues.push({ field: 'workout.finished_at', reason: 'invalid_range', detail: 'finished_at must be >= started_at' });
    } else if (finished - started > LIMITS.workoutHours * 60 * 60 * 1000) {
      issues.push({ field: 'workout.finished_at', reason: 'out_of_range', detail: 'workout duration exceeds ' + LIMITS.workoutHours + ' hours' });
    }
  }

  var rawSets = workout.sets === undefined ? [] : workout.sets;
  var rawNotes = workout.voice_notes === undefined ? [] : workout.voice_notes;
  var setResult = collectSetIssues(rawSets, 'sets');
  for (var si = 0; si < setResult.issues.length; si++) issues.push(setResult.issues[si]);

  var notes = [];
  if (!Array.isArray(rawNotes)) {
    issues.push({ field: 'voice_notes', reason: 'invalid_type', detail: 'voice_notes must be an array' });
  } else if (rawNotes.length > LIMITS.voiceNotes) {
    issues.push({ field: 'voice_notes', reason: 'max_length', detail: 'voice_notes exceeds max length ' + LIMITS.voiceNotes });
  } else {
    for (var j = 0; j < rawNotes.length; j++) {
      var n = rawNotes[j];
      var nPath = 'voice_notes[' + j + ']';
      if (!n || typeof n !== 'object' || typeof n.text !== 'string') {
        issues.push({ field: nPath, reason: 'invalid_type', detail: nPath + ' must be an object with text' });
      } else if (!n.text.trim()) {
        issues.push({ field: nPath + '.text', reason: 'empty', detail: 'empty text at ' + nPath });
      } else if (n.text.length > LIMITS.voiceNoteChars) {
        issues.push({ field: nPath + '.text', reason: 'max_length', detail: 'text exceeds max length ' + LIMITS.voiceNoteChars + ' at ' + nPath });
      } else if (!isFinite(timeIn(n.created_at, nowMs))) {
        issues.push({ field: nPath + '.created_at', reason: 'invalid_timestamp', detail: 'invalid created_at at ' + nPath });
      } else {
        notes.push({ text: n.text, created_at: n.created_at });
      }
    }
  }

  if (Array.isArray(rawSets) && Array.isArray(rawNotes) && rawSets.length + rawNotes.length === 0) {
    issues.push({ field: 'workout', reason: 'empty', detail: 'workout must include at least one set or voice note' });
  }

  if (issues.length > 0 || !setResult.sets) return { workout: null, issues: issues };
  return {
    workout: { id: workout.id, date: workout.date, started_at: workout.started_at, finished_at: workout.finished_at, sets: setResult.sets, voice_notes: notes },
    issues: [],
  };
}

function validateSets(rawSets) {
  if (!Array.isArray(rawSets) || rawSets.length > LIMITS.sets) return null;
  var sets = [];
  for (var i = 0; i < rawSets.length; i++) {
    var s = rawSets[i];
    if (!s || typeof s !== 'object' || typeof s.exercise_id !== 'string' || !UUID.test(s.exercise_id)) return null;
    if (s.position !== i + 1 || !isWhole(s.reps, 1, LIMITS.reps)) return null;
    if (typeof s.weight_kg !== 'number' || !isFinite(s.weight_kg) || s.weight_kg < 0 || s.weight_kg > LIMITS.kg) return null;
    sets.push({ exercise_id: s.exercise_id, position: s.position, reps: s.reps, weight_kg: s.weight_kg });
  }
  return sets;
}

function validateWorkout(workout, nowMs) {
  if (!workout || typeof workout !== 'object') return null;
  if (typeof workout.id !== 'string' || !UUID.test(workout.id)) return null;
  if (typeof workout.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(workout.date)) return null;
  var started = timeIn(workout.started_at, nowMs);
  var finished = timeIn(workout.finished_at, nowMs);
  if (!isFinite(started) || !isFinite(finished) || finished < started) return null;
  if (finished - started > LIMITS.workoutHours * 60 * 60 * 1000) return null;

  var rawSets = workout.sets === undefined ? [] : workout.sets;
  var rawNotes = workout.voice_notes === undefined ? [] : workout.voice_notes;
  if (!Array.isArray(rawNotes) || rawNotes.length > LIMITS.voiceNotes) return null;
  var sets = validateSets(rawSets);
  if (!sets) return null;
  if (sets.length + rawNotes.length === 0) return null;
  var notes = [];
  for (var j = 0; j < rawNotes.length; j++) {
    var n = rawNotes[j];
    if (!n || typeof n !== 'object' || typeof n.text !== 'string') return null;
    if (!n.text.trim() || n.text.length > LIMITS.voiceNoteChars || !isFinite(timeIn(n.created_at, nowMs))) return null;
    notes.push({ text: n.text, created_at: n.created_at });
  }
  return { id: workout.id, date: workout.date, started_at: workout.started_at, finished_at: workout.finished_at, sets: sets, voice_notes: notes };
}

function isWhole(value, min, max) {
  return typeof value === 'number' && Math.floor(value) === value && value >= min && value <= max;
}

function logVoiceIssue(action, detail) {
  if (typeof console === 'undefined' || typeof console.error !== 'function') return;
  try {
    console.error('[roku-pack:voice] ' + action + ' ' + JSON.stringify(detail));
  } catch (e) {
    // Fall back to a plain log if detail cannot be serialized, without breaking the caller.
    console.error('[roku-pack:voice] ' + action);
  }
}

function summarizeGeminiError(response) {
  var raw = String(response.body ?? '');
  try {
    var parsed = JSON.parse(raw);
    if (parsed && parsed.error && typeof parsed.error === 'object') {
      return {
        reason: 'http_error',
        status: response.status,
        errorCode: parsed.error.code ?? null,
        errorStatus: parsed.error.status ?? null,
        message: String(parsed.error.message ?? '').slice(0, 300),
      };
    }
  } catch (e) {
    // Non-JSON error body; fall through to raw snippet.
  }
  return { reason: 'http_error', status: response.status, body: raw.slice(0, 300) };
}

function parseVoiceNotesWithGemini(voiceNotes, catalog, deps) {
  try {
    var prompt =
      'Convert these gym workout voice notes into a JSON array of sets. ' +
      'Convert pounds (lb, lbs, パウンド, ポンド) to kg rounded to 1 decimal place (1 lb = 0.453592 kg). ' +
      'You MUST map every set to an existing exercise_id from the Catalog below using its English (en) or Japanese (ja) name, correcting speech-to-text typos to the closest matching catalog exercise. ' +
      'Do NOT invent or create new exercises. If a note cannot be matched to any exercise in the Catalog, omit it. ' +
      'Each item must have: {"exercise_id": string, "reps": integer 1..1000, "weight_kg": number 0..1000}.\n\n' +
      'Catalog: ' +
      JSON.stringify(catalog.map(function (e) { return { id: e.id, category: e.category, en: e.name, ja: e.name_ja || '' }; })) +
      '\n\nVoice notes:\n' +
      voiceNotes.map(function (n) { return n.text; }).join('\n');

    var response = deps.fetchGemini(prompt, deps.geminiApiKey);
    if (!response) {
      logVoiceIssue('parse', { reason: 'empty_response' });
      return [];
    }
    if (response.status !== 200) {
      logVoiceIssue('parse', summarizeGeminiError(response));
      return [];
    }
    var parsed = JSON.parse(response.body);
    var text = parsed && parsed.candidates && parsed.candidates[0] && parsed.candidates[0].content && parsed.candidates[0].content.parts && parsed.candidates[0].content.parts[0] && parsed.candidates[0].content.parts[0].text;
    if (typeof text !== 'string') {
      logVoiceIssue('parse', { reason: 'missing_text', body: String(response.body || '').slice(0, 500) });
      return [];
    }
    var items = JSON.parse(text);
    if (!Array.isArray(items)) {
      logVoiceIssue('parse', { reason: 'non_array_json' });
      return [];
    }
    var valid = items.filter(function (item) {
      return (
        item &&
        typeof item === 'object' &&
        isWhole(item.reps, 1, LIMITS.reps) &&
        typeof item.weight_kg === 'number' &&
        isFinite(item.weight_kg) &&
        item.weight_kg >= 0 &&
        item.weight_kg <= LIMITS.kg
      );
    });
    if (items.length > 0 && valid.length === 0) {
      logVoiceIssue('parse', { reason: 'all_items_filtered', count: items.length });
    }
    return valid;
  } catch (e) {
    logVoiceIssue('parse', { reason: 'exception', message: e && e.message ? String(e.message) : String(e) });
    return [];
  }
}

// Resolves parsed sets strictly against existing catalog exercises (never creates new exercises from voice input).
function resolveParsedSets(parsed, catalog, userId, startPosition, deps) {
  var byId = new Map(catalog.map(function (e) { return [e.id, e]; }));
  var added = [];
  var position = startPosition;
  parsed.forEach(function (item) {
    if (position >= LIMITS.sets) return;
    var ex = typeof item.exercise_id === 'string' ? byId.get(item.exercise_id) : undefined;
    if (!ex && typeof item.exercise_name === 'string') {
      var norm = normaliseName(item.exercise_name);
      if (norm) {
        var key = nameKey(norm);
        ex = catalog.filter(function (e) {
          return exerciseNameKeys(e).indexOf(key) !== -1;
        })[0];
      }
    }
    if (!ex) return;
    position += 1;
    added.push({
      exercise_id: ex.id,
      position: position,
      reps: item.reps,
      weight_kg: Math.round(item.weight_kg * 10) / 10,
    });
  });
  return added;
}

function convertWorkoutVoiceNotes(workoutId, userId, deps) {
  var existingSets = deps.db.readRows('sets').filter(function (row) {
    return cellText(row[1]) === workoutId;
  });
  var voiceNotes = deps.db
    .readRows('voice_notes')
    .filter(function (row) {
      return cellText(row[1]) === workoutId;
    })
    .map(function (row) {
      return { text: cellText(row[2]), created_at: cellText(row[3]) };
    });
  if (existingSets.length > 0 || voiceNotes.length === 0) return 0;
  if (!deps.geminiApiKey || !deps.fetchGemini) {
    logVoiceIssue('convert', { workoutId: workoutId, reason: !deps.geminiApiKey ? 'missing_api_key' : 'missing_fetch' });
    return 0;
  }

  var initialCatalog = readExercisesCached(deps);
  var aiParsed = parseVoiceNotesWithGemini(voiceNotes, initialCatalog, deps);
  if (aiParsed.length === 0) return 0;

  return deps.lock.withLock(function () {
    var setsNow = deps.db.readRows('sets').filter(function (row) {
      return cellText(row[1]) === workoutId;
    });
    if (setsNow.length > 0) return 0;

    var catalog = readExercisesCached(deps);
    var added = resolveParsedSets(aiParsed, catalog, userId, 0, deps);
    if (aiParsed.length > 0 && added.length === 0) {
      logVoiceIssue('convert', { workoutId: workoutId, reason: 'no_catalog_match', parsedCount: aiParsed.length });
    }
    if (added.length > 0) {
      deps.db.ensureTab('sets', TABS.sets);
      appendWithRoom(
        deps.db,
        'sets',
        added.map(function (s) {
          return [asText(deps.newId()), asText(workoutId), asText(s.exercise_id), s.position, s.reps, s.weight_kg];
        }),
      );
      deps.flush();
    }
    return added.length;
  });
}

function backfillVoiceNotes(deps) {
  var d = deps || realDeps();
  if (!d.db || !d.geminiApiKey || !d.fetchGemini) return { workouts: 0, converted: 0 };
  var workouts = d.db.readRows('workouts');
  var setsByWorkout = new Set(
    d.db.readRows('sets').map(function (row) {
      return cellText(row[1]);
    }),
  );
  var notesByWorkout = new Set(
    d.db.readRows('voice_notes').map(function (row) {
      return cellText(row[1]);
    }),
  );
  var convertedWorkouts = 0;
  var convertedSets = 0;
  workouts.forEach(function (row) {
    var workoutId = cellText(row[WORKOUT.id]);
    var userId = cellText(row[WORKOUT.userId]);
    if (!workoutId || !userId) return;
    if (setsByWorkout.has(workoutId) || !notesByWorkout.has(workoutId)) return;
    var count = convertWorkoutVoiceNotes(workoutId, userId, d);
    if (count > 0) {
      convertedWorkouts += 1;
      convertedSets += count;
    }
  });
  return { workouts: convertedWorkouts, converted: convertedSets };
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

// Creates missing tabs and gives each member row a user_id. Refuses tabs with other headers (from an
// earlier version), so nothing is written into the wrong columns.
function prepareDb(db, newId) {
  Object.keys(TABS).forEach(function (tab) {
    var header = db.readHeader(tab);
    if (!header) return;
    // Columns are only ever appended (e.g. exercises.name_ja), so an older, shorter header
    // that matches as a prefix is fine; ensureTab below rewrites it to the current one.
    var same = header.every(function (name, i) {
      return cellText(name) === TABS[tab][i];
    });
    if (!same) throw new Error('The ' + tab + ' tab is from an earlier version. Delete the old tabs, then run setup again.');
  });
  Object.keys(TABS).forEach(function (tab) {
    db.ensureTab(tab, TABS[tab]);
  });
  readMembers(db).forEach(function (member) {
    if (member.email && !member.userId) db.setCell('members', member.row, MEMBER.userId, asText(newId()));
  });
  // Row numbers as in the sheet (the header is row 1).
  var problems = [];
  var rowsById = new Map();
  readMembers(db).forEach(function (m) {
    if (!m.userId) return;
    if (!UUID.test(m.userId)) problems.push('Not a valid user_id in row ' + (m.row + 2) + '.');
    rowsById.set(m.userId, (rowsById.get(m.userId) || []).concat([m.row + 2]));
  });
  rowsById.forEach(function (rows) {
    if (rows.length > 1) problems.unshift('The same user_id is in rows ' + rows.join(', ') + '.');
  });
  if (problems.length > 0) throw new Error('members: ' + problems.join(' ') + ' Those rows cannot sign in until fixed.');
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

// Run once from the editor (and again after adding members, to give them a user_id). A web app cannot see its
// bound spreadsheet ("getActiveSpreadsheet" is not available there), so this saves the spreadsheet's id for
// requests to open, and creates the tabs.
function setup() {
  var spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
  prepareDb(spreadsheetDb(spreadsheet), function () {
    return Utilities.getUuid();
  });
  var properties = PropertiesService.getScriptProperties();
  properties.setProperty('DB_SPREADSHEET_ID', spreadsheet.getId());
  if (!properties.getProperty('SESSION_SECRET')) {
    properties.setProperty('SESSION_SECRET', Utilities.getUuid() + '-' + Utilities.getUuid());
  }
}

function realDeps() {
  var properties = PropertiesService.getScriptProperties();
  // Only the id saved by setup; never one from the request.
  var spreadsheetId = properties.getProperty('DB_SPREADSHEET_ID');
  var geminiModel = (properties.getProperty('GEMINI_MODEL') ?? 'gemini-3.5-flash-lite').trim();
  if (!geminiModel) geminiModel = 'gemini-3.5-flash-lite';
  var sessionSecret = properties.getProperty('SESSION_SECRET');
  if (!sessionSecret) {
    sessionSecret = Utilities.getUuid() + '-' + Utilities.getUuid();
    properties.setProperty('SESSION_SECRET', sessionSecret);
  }
  return {
    clientId: properties.getProperty('GOOGLE_CLIENT_ID') || '',
    sessionSecret: sessionSecret,
    geminiApiKey: properties.getProperty('GEMINI_API_KEY') || '',
    pushWorkerUrl: (properties.getProperty('PUSH_WORKER_URL') || '').trim(),
    pushDispatchSecret: (properties.getProperty('PUSH_DISPATCH_SECRET') || '').trim(),
    fetchPush: function (url, secret, body) {
      var response = UrlFetchApp.fetch(url, {
        method: 'post',
        contentType: 'application/json',
        headers: { Authorization: 'Bearer ' + secret },
        muteHttpExceptions: true,
        payload: JSON.stringify(body),
      });
      return { status: response.getResponseCode(), body: response.getContentText() };
    },
    nowMs: function () {
      return Date.now();
    },
    newId: function () {
      return Utilities.getUuid();
    },
    fetchTokenInfo: function (idToken) {
      var response = UrlFetchApp.fetch('https://oauth2.googleapis.com/tokeninfo?id_token=' + encodeURIComponent(idToken), {
        method: 'get',
        muteHttpExceptions: true,
      });
      return { status: response.getResponseCode(), body: response.getContentText() };
    },
    fetchGemini: function (prompt, apiKey) {
      var url = 'https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(geminiModel) + ':generateContent';
      var response = UrlFetchApp.fetch(url, {
        method: 'post',
        contentType: 'application/json',
        headers: { 'x-goog-api-key': apiKey },
        muteHttpExceptions: true,
        payload: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { responseMimeType: 'application/json', temperature: 0 },
        }),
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
    encodeBase64Url: function (text) {
      return Utilities.base64EncodeWebSafe(Utilities.newBlob(text).getBytes()).replace(/=+$/, '');
    },
    hmacSha256Base64Url: function (text, secret) {
      return Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(text, secret, Utilities.Charset.UTF_8)).replace(/=+$/, '');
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
    // The first row, or null if there is no such tab.
    readHeader: function (tab) {
      var sheet = spreadsheet.getSheetByName(tab);
      if (!sheet) return null;
      return sheet.getRange(1, 1, 1, Math.max(1, sheet.getLastColumn())).getValues()[0];
    },
    lastRow: function (tab) {
      return spreadsheet.getSheetByName(tab).getLastRow();
    },
    maxRowsOf: function (tab) {
      return spreadsheet.getSheetByName(tab).getMaxRows();
    },
    addRows: function (tab, count) {
      var sheet = spreadsheet.getSheetByName(tab);
      sheet.insertRowsAfter(sheet.getMaxRows(), count);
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
      var sheet = spreadsheet.getSheetByName(tab) || spreadsheet.insertSheet(tab);
      // Always (re)write the header, so appended columns appear after setup runs again.
      sheet.getRange(1, 1, 1, header.length).setValues([header]);
    },
  };
}

// For the tests and demo mode (Node / the app bundle). Apps Script has no `module`.
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { handleRequest: handleRequest, prepareDb: prepareDb, parseBody: parseBody, backfillVoiceNotes: backfillVoiceNotes, TABS: TABS, LIMITS: LIMITS, CATEGORIES: CATEGORIES };
}
