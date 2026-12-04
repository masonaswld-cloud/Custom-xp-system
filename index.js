const express = require("express");
const { createClient } = require("@supabase/supabase-js");

const app = express();
app.use(express.json());

const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

const PORT = process.env.PORT || 3000;

const BASE_XP = 100;
const XP_MULTIPLIER = 1.5;
const COOLDOWN = 50000;

function requiredXP(level) {
  return Math.floor(BASE_XP * Math.pow(XP_MULTIPLIER, level));
}

app.get("/", (req, res) => {
  res.json({ success: true, message: "Custom XP API is online!" });
});

// GIVE XP
app.post("/message", async (req, res) => {
  try {
    const { userId, guildId } = req.body;

    if (!userId || !guildId) {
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

    const user = existing || {
      guild_id: guildId,
      user_id: userId,
      xp: 0,
      total_xp: 0,
      level: 0,
      last_xp: 0
    };

    if (now - Number(user.last_xp || 0) < COOLDOWN) {
      return res.json({
        success: true,
        awarded: false,
        earnedXP: 0,
        leveledUp: false,
        userId,
        guildId,
        xp: user.xp,
        totalXp: user.total_xp,
        level: user.level,
        lastXp: user.last_xp,
        requiredXP: requiredXP(user.level)
      });
    }

    const earnedXP = Math.floor(Math.random() * 11) + 15;

    let xp = Number(user.xp || 0) + earnedXP;
    let totalXp = Number(user.total_xp || 0) + earnedXP;
    let level = Number(user.level || 0);
    let leveledUp = false;

    while (xp >= requiredXP(level)) {
      xp -= requiredXP(level);
      level++;
      leveledUp = true;
    }

    const updated = {
      guild_id: guildId,
      user_id: userId,
      xp,
      total_xp: totalXp,
      level,
      last_xp: now
    };

    const { error: saveError } = await supabase
      .from("xp_users")
      .upsert(updated, { onConflict: "guild_id,user_id" });

    if (saveError) throw saveError;

    res.json({
      success: true,
      awarded: true,
      earnedXP,
      leveledUp,
      userId,
      guildId,
      xp,
      totalXp,
      level,
      lastXp: now,
      requiredXP: requiredXP(level)
    });

  } catch (error) {
    console.error(error);
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

// RANK
app.get("/rank", async (req, res) => {
  try {
    const { guildId, userId } = req.query;

    if (!guildId || !userId) {
      return res.status(400).json({
        success: false,
        error: "guildId and userId are required"
      });
    }

    const { data: user, error } = await supabase
      .from("xp_users")
      .select("*")
      .eq("guild_id", guildId)
      .eq("user_id", userId)
      .maybeSingle();

    if (error) throw error;

    if (!user) {
      return res.json({
        success: true,
        found: false,
        userId,
        guildId,
        xp: 0,
        totalXp: 0,
        level: 0,
        rank: null,
        requiredXP: requiredXP(0)
      });
    }

    const { data: members, error: rankError } = await supabase
      .from("xp_users")
      .select("user_id,level,total_xp")
      .eq("guild_id", guildId)
      .order("level", { ascending: false })
      .order("total_xp", { ascending: false });

    if (rankError) throw rankError;

    const rank = members.findIndex(m => m.user_id === userId) + 1;

    res.json({
      success: true,
      found: true,
      userId,
      guildId,
      xp: user.xp,
      totalXp: user.total_xp,
      level: user.level,
      rank,
      lastXp: user.last_xp,
      requiredXP: requiredXP(user.level)
    });

  } catch (error) {
    console.error(error);
    res.status(500).json({
      success: false,
      error: error.message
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
        error: "guildId is required"
      });
    }

    const { data, error } = await supabase
      .from("xp_users")
      .select("user_id,level,total_xp")
      .eq("guild_id", guildId)
      .order("level", { ascending: false })
      .order("total_xp", { ascending: false })
      .limit(100);

    if (error) throw error;

    const leaderboard = data.map((member, index) => ({
      rank: index + 1,
      userId: member.user_id,
      level: member.level,
      totalXp: member.total_xp
    }));

    const medals = ["🥇", "🥈", "🥉"];

    const lines = leaderboard.map(member => {
      const medal = medals[member.rank - 1] || "🏅";

      return `${medal} **#${member.rank}** <@${member.userId}> — Level ${member.level} | ${member.totalXp} XP`;
    });

    const maxLength = 1800;
    const messages = [];
    let current = "🏆 **TOP 100 XP LEADERBOARD**\n\n";

    for (const line of lines) {
      const addition = line + "\n";

      if (current.length + addition.length > maxLength) {
        messages.push(current);
        current = "";
      }

      current += addition;
    }

    if (current.length > 0) {
      messages.push(current);
    }

    res.json({
      success: true,
      guildId,
      totalMembers: leaderboard.length,
      leaderboard,
      messageCount: messages.length,
      message1: messages[0] || "No leaderboard members yet.",
      message2: messages[1] || "",
      message3: messages[2] || ""
    });

  } catch (error) {
    console.error(error);
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

app.listen(PORT, () => {
  console.log(`Custom XP API running on port ${PORT}`);
});
