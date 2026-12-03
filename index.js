
const express = require("express");
const app = express();

app.use(express.json());

const users = {};

const XP_PER_MESSAGE = 5;
const COOLDOWN = 60 * 1000;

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
      ...user
    });
  }

  user.xp += XP_PER_MESSAGE;
  user.lastXp = now;

  const requiredXP = 100 * Math.pow(1.5, user.level);

  if (user.xp >= requiredXP) {
    user.xp -= Math.ceil(requiredXP);
    user.level++;
  }

  res.json({
    success: true,
    awarded: true,
    ...user,
    requiredXP: Math.ceil(requiredXP)
  });
});

app.get("/", (req, res) => {
  res.send("Custom XP API is online!");
});

const PORT = process.env.PORT || 3000;

app.listen(PORT, () => {
  console.log(`XP API running on port ${PORT}`);
});
