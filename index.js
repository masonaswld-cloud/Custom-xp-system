
const express = require("express");
const app = express();

app.use(express.json());

const users = {};

const XP_PER_MESSAGE = 5;
const COOLDOWN = 60 * 1000;
const BASE_REQUIRED_XP = 100;
const XP_MULTIPLIER = 1.5;

app.post("/message", (req, res) => {
  const { userId, guildId } = req.body;

  if (!userId || !guildId) {
    return res.status(400).json({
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

  if (now - user.lastXp < COOLDOWN) {
    return res.json({
      success: true,
      awarded: false,
      leveledUp: false,
      requiredXP: Math.ceil(
        BASE_REQUIRED_XP * Math.pow(XP_MULTIPLIER, user.level)
      ),
      ...user
    });
  }

  user.xp += XP_PER_MESSAGE;
  user.totalXp += XP_PER_MESSAGE;
  user.lastXp = now;

  let leveledUp = false;

  let requiredXP = Math.ceil(
    BASE_REQUIRED_XP * Math.pow(XP_MULTIPLIER, user.level)
  );

  while (user.xp >= requiredXP) {
    user.xp -= requiredXP;
    user.level++;
    leveledUp = true;

    requiredXP = Math.ceil(
      BASE_REQUIRED_XP * Math.pow(XP_MULTIPLIER, user.level)
    );
  }

  res.json({
    success: true,
    awarded: true,
    leveledUp,
    xp: user.xp,
    totalXp: user.totalXp,
    level: user.level,
    requiredXP,
    lastXp: user.lastXp
  });
});

app.get("/", (req, res) => {
  res.send("Custom XP API is online!");
});

const PORT = process.env.PORT || 3000;

app.listen(PORT, () => {
  console.log(`XP API running on port ${PORT}`);
});
