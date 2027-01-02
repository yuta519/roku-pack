// Notification preferences, in-app notifications, and Web Push dispatch helpers.
// Shares the global Apps Script runtime scope with backend/Code.js.

function normalizeNotifLanguage(value) {
  return value === 'ja-JP' ? 'ja-JP' : 'en-US';
}

function formatLocalizedPushBody(kind, lang, params) {
  var isJa = normalizeNotifLanguage(lang) === 'ja-JP';
  var actor = params && typeof params.actor === 'string' ? params.actor : '';
  var emoji = params && typeof params.emoji === 'string' ? params.emoji : '';
  var partnerName = params && typeof params.partnerName === 'string' && params.partnerName.trim()
    ? params.partnerName.trim()
    : 'Roku';
  if (kind === 'workout_logged') {
    return isJa ? actor + 'さんがワークアウトを記録しました' : actor + ' logged a workout';
  }
  if (kind === 'follow') {
    return isJa ? actor + 'さんがあなたをフォローしました' : actor + ' started following you';
  }
  if (kind === 'reaction') {
    return isJa
      ? actor + 'さんがあなたのワークアウトに' + emoji + 'リアクションしました'
      : actor + ' reacted ' + emoji + ' to your workout';
  }
  if (kind === 'comment') {
    return isJa ? actor + 'さんがあなたのワークアウトにコメントしました' : actor + ' commented on your workout';
  }
  if (kind === 'partner_nudge') {
    return isJa ? partnerName + 'が一緒にトレーニングしたがってるよ！💪' : partnerName + ' misses lifting with you! 💪';
  }
  if (kind === 'group_session_invited') {
    var title = params && typeof params.title === 'string' ? params.title : '';
    var groupName = params && typeof params.groupName === 'string' ? params.groupName : '';
    var date = params && typeof params.date === 'string' ? params.date : '';
    var time = params && typeof params.time === 'string' ? params.time : '';
    var when = [date, time].filter(Boolean).join(' ');
    if (isJa) {
      return actor + 'さんが「' + groupName + '」の合トレ「' + title + '」' + (when ? '（' + when + '）' : '') + 'を予定しました。出欠を回答してください';
    }
    return actor + ' scheduled "' + title + '" for ' + groupName + (when ? ' (' + when + ')' : '') + ' — tap to RSVP';
  }
  return '';
}

function readNotificationPrefs(db, memberId) {
  var defaults = {
    enabled: true,
    friend_activity: true,
    kudos: true,
    comments: true,
    language: 'en-US',
    partner_nudges: true,
  };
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
    language: normalizeNotifLanguage(cellText(found[6])),
    partner_nudges: found.length > 7 && cellText(found[7]) !== '' ? asBool(found[7], true) : true,
  };
}

function shouldNotify(db, recipientId, type) {
  var prefs = readNotificationPrefs(db, recipientId);
  var prefKey = type === 'group_session_invited' ? 'friend_activity' : type;
  return Boolean(prefs.enabled && prefs[prefKey]);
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
function isExpoPushToken(value) {
  if (typeof value !== 'string') return false;
  var trimmed = value.trim();
  if (!trimmed || trimmed.length > 256 || /\s/.test(trimmed)) return false;
  return (
    (trimmed.indexOf('ExponentPushToken[') === 0 || trimmed.indexOf('ExpoPushToken[') === 0) &&
    trimmed.charAt(trimmed.length - 1) === ']'
  );
}

function isValidPushEndpoint(value) {
  if (typeof value !== 'string') return false;
  var trimmed = value.trim();
  if (!trimmed || trimmed.length > 2048) return false;
  if (/\s/.test(trimmed)) return false;
  if (isExpoPushToken(trimmed)) return true;
  if (trimmed.indexOf('https://') !== 0) return false;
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

function sendPushBatch(deps, dispatchUrl, secret, subscriptions, payload) {
  var gonePruned = 0;
  var res = deps.fetchPush(dispatchUrl, secret, {
    subscriptions: subscriptions,
    payload: payload,
  });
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
  return gonePruned;
}

function dispatchWebPushNotifications(deps, userIds, payload) {
  try {
    var workerUrl = typeof deps.pushWorkerUrl === 'string' ? deps.pushWorkerUrl.trim() : '';
    var secret = typeof deps.pushDispatchSecret === 'string' ? deps.pushDispatchSecret.trim() : '';
    if (!workerUrl || !secret || typeof deps.fetchPush !== 'function') return { dispatched: 0, gonePruned: 0 };
    if (!Array.isArray(userIds) || userIds.length === 0) return { dispatched: 0, gonePruned: 0 };

    var dispatchUrl = workerUrl.replace(/\/+$/, '');
    if (!/\/push$/i.test(dispatchUrl)) dispatchUrl += '/push';

    var localization = payload && payload.localization && typeof payload.localization === 'object' ? payload.localization : null;
    var basePayload = {
      title: payload && payload.title ? payload.title : 'Roku Pack',
      body: payload && payload.body ? payload.body : '',
      type: payload && payload.type ? payload.type : undefined,
      url: payload && payload.url ? payload.url : '/',
    };

    var seen = {};
    var buckets = {};
    for (var i = 0; i < userIds.length; i++) {
      var uid = cellText(userIds[i]);
      if (!uid || seen[uid]) continue;
      seen[uid] = true;
      var userSubs = readPushSubscriptionsForUser(deps.db, uid);
      if (userSubs.length === 0) continue;
      var bucketKey = localization ? readNotificationPrefs(deps.db, uid).language : 'default';
      if (!buckets[bucketKey]) buckets[bucketKey] = [];
      for (var j = 0; j < userSubs.length; j++) {
        var s = userSubs[j];
        if (isValidPushEndpoint(s.endpoint) && s.p256dh && s.auth) {
          buckets[bucketKey].push({ endpoint: s.endpoint, p256dh: s.p256dh, auth: s.auth });
        }
      }
    }

    var totalDispatched = 0;
    var totalGonePruned = 0;
    var keys = Object.keys(buckets);
    for (var b = 0; b < keys.length; b++) {
      var key = keys[b];
      var subs = buckets[key];
      if (!subs || subs.length === 0) continue;
      var batchPayload = {
        title: basePayload.title,
        body: localization ? formatLocalizedPushBody(localization.kind, key, localization) : basePayload.body,
        url: basePayload.url,
      };
      if (basePayload.type !== undefined) batchPayload.type = basePayload.type;
      totalGonePruned += sendPushBatch(deps, dispatchUrl, secret, subs, batchPayload);
      totalDispatched += subs.length;
    }
    return { dispatched: totalDispatched, gonePruned: totalGonePruned };
  } catch (e) {
    // Web Push errors must never break core workout, kudos, or comment writes.
    return { dispatched: 0, gonePruned: 0 };
  }
}

var PARTNER_NUDGE_COOLDOWN_MS = 3 * 24 * 60 * 60 * 1000;
var PARTNER_NUDGE_LOG_TAB = 'partner_nudge_log';
var PARTNER_NUDGE_LOG_HEADERS = ['user_id', 'last_nudged_at'];

function readPartnerNudgeLogMap(db) {
  var map = {};
  var rows = [];
  try {
    rows = db.readRows(PARTNER_NUDGE_LOG_TAB) || [];
  } catch (e) {
    return map;
  }
  for (var i = 0; i < rows.length; i++) {
    var uid = cellText(rows[i][0]);
    var ts = Date.parse(cellText(rows[i][1]));
    if (uid && Number.isFinite(ts)) {
      if (!map[uid] || ts > map[uid]) map[uid] = ts;
    }
  }
  return map;
}

function runDispatchPartnerNudges(deps) {
  var nowMs = deps.nowMs();
  var nowIso = new Date(nowMs).toISOString();
  var members = readMembers(deps.db).filter(function (m) {
    return m.email && m.userId && m.idOk;
  });
  var workoutRows = [];
  try {
    workoutRows = deps.db.readRows('workouts') || [];
  } catch (e) {
    workoutRows = [];
  }
  var latestWorkoutMs = {};
  for (var w = 0; w < workoutRows.length; w++) {
    var uid = cellText(workoutRows[w][WORKOUT.userId]);
    if (!uid) continue;
    var rawTs = cellText(workoutRows[w][WORKOUT.finishedAt]) || cellText(workoutRows[w][WORKOUT.startedAt]) || cellText(workoutRows[w][WORKOUT.date]);
    var ts = Date.parse(rawTs);
    if (Number.isFinite(ts) && (!latestWorkoutMs[uid] || ts > latestWorkoutMs[uid])) {
      latestWorkoutMs[uid] = ts;
    }
  }
  var nudgeLog = readPartnerNudgeLogMap(deps.db);
  var nudged = 0;
  for (var i = 0; i < members.length; i++) {
    var member = members[i];
    var prefs = readNotificationPrefs(deps.db, member.userId);
    if (!prefs.enabled || prefs.partner_nudges === false) continue;
    if (readPushSubscriptionsForUser(deps.db, member.userId).length === 0) continue;
    var lastWorkout = latestWorkoutMs[member.userId] || 0;
    if (lastWorkout > 0 && nowMs - lastWorkout < PARTNER_NUDGE_COOLDOWN_MS) continue;
    var lastNudge = nudgeLog[member.userId] || 0;
    if (lastNudge > 0 && nowMs - lastNudge < PARTNER_NUDGE_COOLDOWN_MS) continue;
    var pet = typeof readActivePetForUser === 'function' ? readActivePetForUser(deps.db, member.userId) : null;
    var partnerName = pet && pet.name ? pet.name : 'Roku';
    var res = dispatchWebPushNotifications(deps, [member.userId], {
      title: 'Roku Pack',
      url: '/log',
      type: 'partner_nudge',
      localization: { kind: 'partner_nudge', partnerName: partnerName },
    });
    if (res.dispatched > 0) {
      deps.db.ensureTab(PARTNER_NUDGE_LOG_TAB, PARTNER_NUDGE_LOG_HEADERS);
      deps.db.deleteRows(PARTNER_NUDGE_LOG_TAB, function (row) {
        return cellText(row[0]) === member.userId;
      });
      appendWithRoom(deps.db, PARTNER_NUDGE_LOG_TAB, [[asText(member.userId), asText(nowIso)]]);
      nudged += 1;
    }
  }
  if (nudged > 0) deps.flush();
  return ok({ nudged: nudged });
}
