// Notification preferences, in-app notifications, and Web Push dispatch helpers.
// Shares the global Apps Script runtime scope with backend/Code.js.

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
