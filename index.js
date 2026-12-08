
const express = require("express");
const { createClient } = require("@supabase/supabase-js");

const app = express();
app.use(express.json());

const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

const PORT = process.env.PORT || 3000;

// ===================================
// XP SETTINGS
// ===================================

const MESSAGE_MIN_XP = 15;
const MESSAGE_MAX_XP = 40;
const MESSAGE_COOLDOWN = 40 * 1000;

const REACTION_XP = 25;
const REACTION_COOLDOWN = 330 * 1000;

const MAX_LEADERBOARD = 100;
const MEMBERS_PER_PAGE = 10;
const TOTAL_PAGES = 10;

// ===================================
// LEVEL FORMULA
// ===================================

function requiredXP(level) {
  return (level * 100) + 20;
}

// ===================================
// ADD XP HELPER
// ===================================

async function awardXP(userId, guildId, amount, type) {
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
    last_xp: 0,
    last_reaction: 0
  };

  const lastAward = type === "message"
    ? Number(user.last_xp || 0)
    : Number(user.last_reaction || 0);

  const cooldown = type === "message"
    ? MESSAGE_COOLDOWN
    : REACTION_COOLDOWN;

  if (now - lastAward < cooldown) {
    return {
      success: true,
      awarded: false,
      earnedXP: 0,
      userId,
      guildId,
      xp: user.xp,
      totalXp: user.total_xp,
      level: user.level,
      requiredXP: requiredXP(Number(user.level))
    };
  }

  let xp = Number(user.xp || 0) + amount;
  let totalXp = Number(user.total_xp || 0) + amount;
  let level = Number(user.level || 0);

  let leveledUp = false;
  let levelsGained = 0;

  // LEVEL UP AND CARRY OVER LEFTOVER XP
  while (xp >= requiredXP(level)) {
    xp -= requiredXP(level);
    level++;
    leveledUp = true;
    levelsGained++;
  }

  const updated = {
    guild_id: guildId,
    user_id: userId,
    xp,
    total_xp: totalXp,
    level,
    last_xp: type === "message"
      ? now
      : Number(user.last_xp || 0),
    last_reaction: type === "reaction"
      ? now
      : Number(user.last_reaction || 0)
  };

  const { error: saveError } = await supabase
    .from("xp_users")
    .upsert(updated, {
      onConflict: "guild_id,user_id"
    });

  if (saveError) throw saveError;

  return {
    success: true,
    awarded: true,
    earnedXP: amount,
    leveledUp,
    levelsGained,
    userId,
    guildId,
    xp,
    totalXp,
    level,
    lastXp: now,
    requiredXP: requiredXP(level)
  };
}

// ===================================
// HOME
// ===================================

app.get("/", (req, res) => {
  res.json({
    success: true,
    message: "Custom XP API is online!",
    settings: {
      messageXP: "15-40",
      messageCooldown: 40,
      reactionXP: 25,
      reactionCooldown: 330,
      levelFormula: "(level * 100) + 20",
      voiceXP: false,
      leaderboardLimit: 100,
      membersPerPage: 10,
      totalPages: 10
    }
  });
});

// ===================================
// MESSAGE XP
// ===================================

app.post("/message", async (req, res) => {
  try {
    const { userId, guildId } = req.body;

    if (!userId || !guildId) {
      return res.status(400).json({
        success: false,
        error: "guildId and userId are required"
      });
    }

    const earnedXP =
      Math.floor(Math.random() * 26) + 15;

    const result = await awardXP(
      userId,
      guildId,
      earnedXP,
      "message"
    );

    res.json(result);

  } catch (error) {
    console.error(error);

    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

// ===================================
// REACTION XP
// ===================================

app.post("/reaction", async (req, res) => {
  try {
    const { userId, guildId } = req.body;

    if (!userId || !guildId) {
      return res.status(400).json({
        success: false,
        error: "guildId and userId are required"
      });
    }

    const result = await awardXP(
      userId,
      guildId,
      REACTION_XP,
      "reaction"
    );

    res.json(result);

  } catch (error) {
    console.error(error);

    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

// ===================================
// RANK
// ===================================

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

    const rank = members.findIndex(
      member => member.user_id === userId
    ) + 1;

    res.json({
      success: true,
      found: true,
      userId,
      guildId,
      xp: user.xp,
      totalXp: user.total_xp,
      level: user.level,
      rank: rank || null,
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

// ===================================
// TOP 100 LEADERBOARD
// 10 MEMBERS PER PAGE
// ===================================

app.get("/leaderboard", async (req, res) => {
  try {
    const { guildId } = req.query;

    const requestedPage =
      parseInt(req.query.page, 10) || 1;

    const page = Math.min(
      TOTAL_PAGES,
      Math.max(1, requestedPage)
    );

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
      .order("user_id", { ascending: true })
      .limit(MAX_LEADERBOARD);

    if (error) throw error;

    const start = (page - 1) * MEMBERS_PER_PAGE;

    const members = data.slice(
      start,
      start + MEMBERS_PER_PAGE
    );

    const leaderboard = members.map((member, index) => ({
      rank: start + index + 1,
      userId: member.user_id,
      level: member.level,
      totalXp: member.total_xp
    }));

    const medals = ["🥇", "🥈", "🥉"];

    const lines = leaderboard.map(member => {
      const medal = medals[member.rank - 1] || "🏅";

      return `${medal} **#${member.rank}** <@${member.userId}> — Level ${member.level} | ${member.totalXp} XP`;
    });

    const message =
      `🏆 **TOP 100 XP LEADERBOARD**\n` +
      `📄 **PAGE ${page}/10**\n\n` +
      (lines.length
        ? lines.join("\n")
        : "No members on this page yet.");

    res.json({
      success: true,
      guildId,
      page,
      totalPages: TOTAL_PAGES,
      totalMembers: data.length,
      membersPerPage: MEMBERS_PER_PAGE,
      hasPrevious: page > 1,
      hasNext: page < TOTAL_PAGES &&
        start + MEMBERS_PER_PAGE < data.length,
      previousPage: page > 1 ? page - 1 : null,
      nextPage: page < TOTAL_PAGES ? page + 1 : null,
      leaderboard,
      message1: message,
      message2: "",
      message3: ""
    });

  } catch (error) {
    console.error(error);

    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

// ===================================
// START SERVER
// ===================================

app.listen(PORT, () => {
  console.log(`Custom XP API running on port ${PORT}`);
});
