
const express = require("express");
const app = express();

app.use(express.json());

// SETTINGS
const MIN_XP = 15;
const MAX_XP = 25;
const COOLDOWN = 60 * 1000;
const BASE_REQUIRED_XP = 100;
const XP_MULTIPLIER = 1.5;

// USER STORAGE
const users = {};

// MESSAGE XP SYSTEM
app.post("/message", (req, res) => {
  const { userId, guildId } = req.body;

  if (!userId || !guildId) {
    return res.status(400).json({
      success: false,
      error: "Missing userId or guildId"
    });
  }

  const key = `${guildId}_${userId}`;

  if (!users[key]) {
    users[key] = {
      userId,
      guildId,
      xp: 0,
      totalXp: 0,
      level: 0,
      lastXp: 0
    };
  }

  const user = users[key];
  const now = Date.now();

  const requiredXP = Math.ceil(
    BASE_REQUIRED_XP * Math.pow(XP_MULTIPLIER, user.level)
  );

  // COOLDOWN
  if (now - user.lastXp < COOLDOWN) {
    return res.json({
      success: true,
      awarded: false,
      leveledUp: false,
      earnedXP: 0,
      ...user,
      requiredXP
    });
  }

  // RANDOM XP: 15-25
  const earnedXP = Math.floor(
    Math.random() * (MAX_XP - MIN_XP + 1)
  ) + MIN_XP;

  user.xp += earnedXP;
  user.totalXp += earnedXP;
  user.lastXp = now;

  // LEVEL-UP SYSTEM
  let leveledUp = false;

  let nextRequiredXP = Math.ceil(
    BASE_REQUIRED_XP * Math.pow(XP_MULTIPLIER, user.level)
  );

  while (user.xp >= nextRequiredXP) {
    user.xp -= nextRequiredXP;
    user.level++;
    leveledUp = true;

    nextRequiredXP = Math.ceil(
      BASE_REQUIRED_XP * Math.pow(XP_MULTIPLIER, user.level)
    );
  }

  res.json({
    success: true,
    awarded: true,
    earnedXP,
    leveledUp,
    ...user,
    requiredXP: nextRequiredXP
  });
});

// RANK ENDPOINT
app.get("/rank", (req, res) => {
  const { userId, guildId } = req.query;

  if (!userId || !guildId) {
    return res.status(400).json({
      success: false,
      error: "Missing userId or guildId"
    });
  }

  const key = `${guildId}_${userId}`;

  const user = users[key] || {
    userId,
    guildId,
    xp: 0,
    totalXp: 0,
    level: 0,
    lastXp: 0
  };

  const requiredXP = Math.ceil(
    BASE_REQUIRED_XP * Math.pow(XP_MULTIPLIER, user.level)
  );

  res.json({
    success: true,
    ...user,
    requiredXP
  });
});

// TOP 100 LEADERBOARD
app.get("/leaderboard", (req, res) => {
  const { guildId } = req.query;

  if (!guildId) {
    return res.status(400).json({
      success: false,
      error: "Missing guildId"
    });
  }

  const leaderboard = Object.values(users)
    .filter(user => user.guildId === guildId)
    .sort((a, b) =>
      b.level - a.level || b.totalXp - a.totalXp
    )
    .slice(0, 100)
    .map((user, index) => ({
      rank: index + 1,
      userId: user.userId,
      level: user.level,
      totalXp: user.totalXp
    }));

  res.json({
    success: true,
    guildId,
    totalMembers: leaderboard.length,
    leaderboard
  });
});

// HOME
app.get("/", (req, res) => {
  res.send("Custom XP API is online!");
});

// START SERVER
const PORT = process.env.PORT || 3000;

app.listen(PORT, () => {
  console.log(`XP API running on port ${PORT}`);
});
