const express = require("express");
const { createClient } = require("@supabase/supabase-js");

const app = express();
app.use(express.json());

const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

const PORT = process.env.PORT || 10000;
const COOLDOWN = 45 * 1000;

// XP requirements
function requiredXP(level) {
  if (level === 0) return 30;
  return Math.floor(100 * Math.pow(1.5, level - 1));
}

// Calculate level from lifetime XP
function calculateLevel(totalXp) {
  let level = 0;
  let remainingXp = totalXp;

  while (remainingXp >= requiredXP(level)) {
    remainingXp -= requiredXP(level);
    level++;
  }

  return {
    level,
    xp: remainingXp,
    requiredXP: requiredXP(level)
  };
}

// Health check
app.get("/", (req, res) => {
  res.json({
    success: true,
    message: "XP API is online!"
  });
});

// Award XP from BotGhost message event
app.get("/message", async (req, res) => {
  try {
    const { guildId, userId } = req.query;

    if (!guildId || !userId) {
      return res.status(400).json({
        success: false,
        error: "guildId and userId are required"
      });
    }

    const { data: existing, error: fetchError } = await supabase
      .from("xp_users")
      .select("*")
      .eq("guild_id", guildId)
      .eq("user_id", userId)
      .maybeSingle();

    if (fetchError) throw fetchError;

    const now = Date.now();

    if (
      existing &&
      existing.last_xp &&
      now - Number(existing.last_xp) < COOLDOWN
    ) {
      return res.json({
        success: true,
        awarded: false,
        reason: "cooldown",
        cooldownRemaining: Math.ceil(
          (COOLDOWN - (now - Number(existing.last_xp))) / 1000
        )
      });
    }

    // Random XP: 15–25
    const earnedXP = Math.floor(Math.random() * 11) + 15;

    const totalXp = Number(existing?.total_xp || 0) + earnedXP;
    const calculated = calculateLevel(totalXp);

    const { data, error } = await supabase
      .from("xp_users")
      .upsert({
        guild_id: guildId,
        user_id: userId,
        xp: calculated.xp,
        total_xp: totalXp,
        level: calculated.level,
        last_xp: now
      }, {
        onConflict: "guild_id,user_id"
      })
      .select()
      .single();

    if (error) throw error;

    res.json({
      success: true,
      awarded: true,
      earnedXP,
      leveledUp: calculated.level > Number(existing?.level || 0),
      userId,
      guildId,
      xp: data.xp,
      totalXp: data.total_xp,
      level: data.level,
      lastXp: data.last_xp,
      requiredXP: calculated.requiredXP
    });

  } catch (error) {
    console.error("XP Error:", error);

    res.status(500).json({
      success: false,
      error: "Failed to save XP",
      details: error.message
    });
  }
});

// Get user's rank
app.get("/rank", async (req, res) => {
  try {
    const { guildId, userId } = req.query;

    if (!guildId || !userId) {
      return res.status(400).json({
        success: false,
        error: "guildId and userId are required"
      });
    }

    const { data, error } = await supabase
      .from("xp_users")
      .select("*")
      .eq("guild_id", guildId)
      .order("level", { ascending: false })
      .order("total_xp", { ascending: false });

    if (error) throw error;

    const index = data.findIndex(user => user.user_id === userId);

    if (index === -1) {
      return res.status(404).json({
        success: false,
        error: "User not found"
      });
    }

    const user = data[index];

    res.json({
      success: true,
      rank: index + 1,
      totalMembers: data.length,
      userId,
      guildId,
      xp: user.xp,
      totalXp: user.total_xp,
      level: user.level,
      requiredXP: requiredXP(user.level)
    });

  } catch (error) {
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

// Get Top 100 leaderboard
app.get("/leaderboard", async (req, res) => {
  try {
    const { guildId } = req.query;

    if (!guildId) {
      return res.status(400).json({
        success: false,
        error: "guildId is required"
      });
    }

    const { data, error } = await supabase
      .from("xp_users")
      .select("*")
      .eq("guild_id", guildId)
      .order("level", { ascending: false })
      .order("total_xp", { ascending: false })
      .limit(100);

    if (error) throw error;

    res.json({
      success: true,
      totalMembers: data.length,
      leaderboard: data.map((user, index) => ({
        rank: index + 1,
        userId: user.user_id,
        level: user.level,
        xp: user.xp,
        totalXp: user.total_xp,
        requiredXP: requiredXP(user.level)
      }))
    });

  } catch (error) {
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

app.listen(PORT, () => {
  console.log(`XP API running on port ${PORT}`);
});
