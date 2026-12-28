// Follows, gym groups, and open community/event helpers.
// Shares the global Apps Script runtime scope with backend/Code.js.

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
    var adminIds = parseStringListJson(cellText(comRows[i][8])).filter(function (uid) {
      return uid !== hostId && memberIds.indexOf(uid) !== -1;
    });
    communities.push({
      id: id,
      name: name,
      description: cellText(comRows[i][2]),
      visibility: vis,
      hostId: hostId,
      memberIds: memberIds,
      adminIds: adminIds,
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
    asText(JSON.stringify(Array.isArray(c.adminIds) ? c.adminIds : [])),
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
