
const express = require("express");
const app = express();

app.use(express.json());

const users = {};

const XP_PER_MESSAGE = 5;
const COOLDOWN = 60 * 1000;
const BASE_REQUIRED_XP = 100;
const XP_MULTIPLIER = 1.5;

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

  if (now - user.lastXp < COOLDOWN) {
    return res.json({
      success: true,
      awarded: false,
      leveledUp: false,
      ...user,
      requiredXP
    });
  }

  user.xp += XP_PER_MESSAGE;
  user.totalXp += XP_PER_MESSAGE;
  user.lastXp = now;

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
    leveledUp,
    ...user,
    requiredXP: nextRequiredXP
  });
});

// RANK LOOKUP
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

// HOME
app.get("/", (req, res) => {
  res.send("Custom XP API is online!");
});

const PORT = process.env.PORT || 3000;

app.listen(PORT, () => {
  console.log(`XP API running on port ${PORT}`);
});
