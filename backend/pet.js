// Pet, partner progress, skins, and user/partner XP helpers.
// Shares the global Apps Script runtime scope with backend/Code.js.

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
  return value === 'suit' || value === 'hoodie' ? value : 'classic';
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
