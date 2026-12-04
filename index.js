const express = require("express");
const app = express();

app.use(express.json());

const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

const TABLE = "xp_users";

const MIN_XP = 15;
const MAX_XP = 25;
const COOLDOWN = 60 * 1000;
const BASE_REQUIRED_XP = 100;
const XP_MULTIPLIER = 1.5;

const PORT = process.env.PORT || 3000;

// CHECK SETTINGS
if (!SUPABASE_URL || !SUPABASE_KEY) {
  console.error("Missing Supabase environment variables!");
}

// DATABASE REQUEST
async function dbRequest(path, method = "GET", body = null) {
  const options = {
    method,
    headers: {
      apikey: SUPABASE_KEY,
      Authorization: `Bearer ${SUPABASE_KEY}`,
      "Content-Type": "application/json",
      Prefer: "return=representation"
    }
  };

  if (body !== null) {
    options.body = JSON.stringify(body);
  }

  const response = await fetch(
    `${SUPABASE_URL}/rest/v1/${TABLE}${path}`,
    options
  );

  const text = await response.text();

  console.log("SUPABASE STATUS:", response.status);

  if (!response.ok) {
    console.error("SUPABASE ERROR:", text);
    throw new Error(text);
  }

  return text ? JSON.parse(text) : [];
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
    `?select=*` +
    `&guild_id=eq.${encodeURIComponent(guildId)}` +
    `&user_id=eq.${encodeURIComponent(userId)}`;

  const data = await dbRequest(path);

  return data[0] || null;
}

// MESSAGE XP
app.post("/message", async (req, res) => {
  try {
    const { userId, guildId } = req.body;

    if (!userId || !guildId) {
      return res.status(400).json({
        success: false,
        error: "Missing userId or guildId"
      });
    }

    console.log("XP REQUEST:", userId, guildId);

    const now = Date.now();

    let user = await findUser(guildId, userId);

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
        earnedXP: 0,
        leveledUp: false,
        ...current,
        requiredXP
      });
    }

    // RANDOM XP
    const earnedXP =
      Math.floor(Math.random() * (MAX_XP - MIN_XP + 1)) + MIN_XP;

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

    // SAVE TO SUPABASE
    const saveData = {
      guild_id: guildId,
      user_id: userId,
      xp: current.xp,
      total_xp: current.totalXp,
      level: current.level,
      last_xp: current.lastXp
    };

    let saved;

    if (user.id) {
      saved = await dbRequest(
        `?id=eq.${encodeURIComponent(user.id)}`,
        "PATCH",
        saveData
      );
    } else {
      saved = await dbRequest(
        "?on_conflict=guild_id,user_id",
        "POST",
        saveData
      );
    }

    if (!saved || saved.length === 0) {
      throw new Error("Supabase did not confirm the XP save.");
    }

    console.log("XP SAVED:", saved[0]);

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
      error: "Failed to save XP",
      details: error.message
    });
  }
});

// RANK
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
app.listen(PORT, () => {
  console.log(`XP API running on port ${PORT}`);
});
