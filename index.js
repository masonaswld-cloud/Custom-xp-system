
const express = require("express");
const app = express();

app.use(express.json());

// SUPABASE SETTINGS
const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

const TABLE = "xp_users";

// XP SETTINGS
const MIN_XP = 15;
const MAX_XP = 25;
const COOLDOWN = 60 * 1000;
const BASE_REQUIRED_XP = 100;
const XP_MULTIPLIER = 1.5;

// CHECK SETTINGS
if (!SUPABASE_URL || !SUPABASE_KEY) {
  console.error("Missing Supabase environment variables");
}

// DATABASE REQUEST
async function dbRequest(path, method = "GET", body = null) {
  const options = {
    method,
    headers: {
      "apikey": SUPABASE_KEY,
      "Authorization": `Bearer ${SUPABASE_KEY}`,
      "Content-Type": "application/json",
      "Prefer": "return=representation"
    }
  };

  if (body) {
    options.body = JSON.stringify(body);
  }

  const response = await fetch(
    `${SUPABASE_URL}/rest/v1/${TABLE}${path}`,
    options
  );

  const data = await response.json();

  if (!response.ok) {
    throw new Error(JSON.stringify(data));
  }

  return data;
}

// REQUIRED XP
function getRequiredXP(level) {
  return Math.ceil(
    BASE_REQUIRED_XP * Math.pow(XP_MULTIPLIER, level)
  );
}

// FIND USER
async function findUser(guildId, userId) {
  const path =
    `?select=*&guild_id=eq.${encodeURIComponent(guildId)}` +
    `&user_id=eq.${encodeURIComponent(userId)}`;

  const data = await dbRequest(path);

  return data[0] || null;
}

// MESSAGE XP SYSTEM
app.post("/message", async (req, res) => {
  try {
    const { userId, guildId } = req.body;

    if (!userId || !guildId) {
      return res.status(400).json({
        success: false,
        error: "Missing userId or guildId"
      });
    }

    let user = await findUser(guildId, userId);
    const now = Date.now();

    if (!user) {
      user = {
        guild_id: guildId,
        user_id: userId,
        xp: 0,
        total_xp: 0,
        level: 0,
        last_xp: 0
      };
    }

    const current = {
      userId,
      guildId,
      xp: Number(user.xp),
      totalXp: Number(user.total_xp),
      level: Number(user.level),
      lastXp: Number(user.last_xp)
    };

    let requiredXP = getRequiredXP(current.level);

    // COOLDOWN
    if (now - current.lastXp < COOLDOWN) {
      return res.json({
        success: true,
        awarded: false,
        leveledUp: false,
        earnedXP: 0,
        ...current,
        requiredXP
      });
    }

    // RANDOM XP: 15-25
    const earnedXP =
      Math.floor(Math.random() * 11) + 15;

    current.xp += earnedXP;
    current.totalXp += earnedXP;
    current.lastXp = now;

    // LEVEL UP
    let leveledUp = false;

    while (current.xp >= requiredXP) {
      current.xp -= requiredXP;
      current.level++;
      leveledUp = true;

      requiredXP = getRequiredXP(current.level);
    }

    // SAVE PERMANENTLY
    const saveData = {
      guild_id: guildId,
      user_id: userId,
      xp: current.xp,
      total_xp: current.totalXp,
      level: current.level,
      last_xp: current.lastXp
    };

    if (user.guild_id) {
      await dbRequest(
        `?guild_id=eq.${encodeURIComponent(guildId)}` +
        `&user_id=eq.${encodeURIComponent(userId)}`,
        "PATCH",
        saveData
      );
    } else {
      await dbRequest(
        "?on_conflict=guild_id,user_id",
        "POST",
        saveData
      );
    }

    res.json({
      success: true,
      awarded: true,
      earnedXP,
      leveledUp,
      ...current,
      requiredXP
    });

  } catch (error) {
    console.error("MESSAGE ERROR:", error);

    res.status(500).json({
      success: false,
      error: "Failed to save XP"
    });
  }
});

// RANK ENDPOINT
app.get("/rank", async (req, res) => {
  try {
    const { userId, guildId } = req.query;

    if (!userId || !guildId) {
      return res.status(400).json({
        success: false,
        error: "Missing userId or guildId"
      });
    }

    const user = await findUser(guildId, userId);

    const result = user ? {
      userId: user.user_id,
      guildId: user.guild_id,
      xp: Number(user.xp),
      totalXp: Number(user.total_xp),
      level: Number(user.level),
      lastXp: Number(user.last_xp)
    } : {
      userId,
      guildId,
      xp: 0,
      totalXp: 0,
      level: 0,
      lastXp: 0
    };

    res.json({
      success: true,
      ...result,
      requiredXP: getRequiredXP(result.level)
    });

  } catch (error) {
    console.error("RANK ERROR:", error);

    res.status(500).json({
      success: false,
      error: "Failed to get rank"
    });
  }
});

// TOP 100 LEADERBOARD
app.get("/leaderboard", async (req, res) => {
  try {
    const { guildId } = req.query;

    if (!guildId) {
      return res.status(400).json({
        success: false,
        error: "Missing guildId"
      });
    }

    const path =
      `?select=user_id,level,total_xp` +
      `&guild_id=eq.${encodeURIComponent(guildId)}` +
      `&order=level.desc,total_xp.desc` +
      `&limit=100`;

    const users = await dbRequest(path);

    const leaderboard = users.map((user, index) => ({
      rank: index + 1,
      userId: user.user_id,
      level: Number(user.level),
      totalXp: Number(user.total_xp)
    }));

    res.json({
      success: true,
      guildId,
      totalMembers: leaderboard.length,
      leaderboard
    });

  } catch (error) {
    console.error("LEADERBOARD ERROR:", error);

    res.status(500).json({
      success: false,
      error: "Failed to get leaderboard"
    });
  }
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
