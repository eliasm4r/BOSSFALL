-- BOSSFALL: the app writes {"boss": "..."} into this mod's data file before launching Isaac.
-- On the next NEW run we jump to the boss floor, teleport into its room and hand out random items
-- scaled to how far in the game that boss is. The request is consumed once, so normal runs stay normal.
local mod = RegisterMod("BOSSFALL", 1)
local json = require("json")

-- stage: debug-console "stage" argument. n: items (any pool, any quality),
-- hearts: extra heart containers, sub: boss room subtype (BossType) when the floor has several boss rooms.
-- Item counts picked with the players: 8 at Mom, 24 at Delirium, the rest in between.
local BOSSES = {
  ["Mom"]          = { stage = "6",   n = 8, hearts = 2 },
  ["Mom's Heart"]  = { stage = "8",   n = 10, hearts = 3 },
  ["Hush"]         = { stage = "9",   n = 12, hearts = 4 },
  ["Satan"]        = { stage = "10",  n = 13, hearts = 4 },
  ["Isaac"]        = { stage = "10a", n = 13, hearts = 4 },
  ["???"]          = { stage = "11a", n = 15, hearts = 5, notSub = 55 },
  ["The Lamb"]     = { stage = "11",  n = 15, hearts = 5, notSub = 55 },
  ["Mega Satan"]   = { stage = "11",  n = 16, hearts = 5, sub = 55 },
  ["Delirium"]     = { stage = "12",  n = 24, hearts = 6, sub = 70 },
  ["Mother"]       = { stage = "8c",  n = 14, hearts = 5 },
  -- Straight into the arena, past Dogma: the two commands of the game's own "macro beast".
  ["The Beast"]    = { stage = "13",  n = 18, hearts = 6, go = "x.itemdungeon.666", beast = true },
}

-- Random character: every playable one but the Lost and the Tainted Lost (10, 31): one hit and it is over.
-- 0-19: Isaac, Magdalene, Cain, Judas, ???, Eve, Samson, Azazel, Lazarus, Eden, Lilith(13), Keeper(14),
-- Apollyon(15), Forgotten(16), Bethany(18), Jacob & Esau(19). 21-37: the tainted ones.
-- Forgotten, Jacob & Esau, Tainted Forgotten and Tainted Jacob have a second body (soul / Esau / Dark Esau):
-- it may not appear when switching character mid-run. Kept on purpose, being tested by the players.
local CHARACTERS = { 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 13, 14, 15, 16, 18, 19,
  21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 32, 33, 34, 35, 36, 37 }
local SOUL_ONLY, BONE, NO_HEARTS = { [4] = true, [25] = true, [36] = true }, { [16] = true }, { [14] = true, [33] = true, [35] = true }

-- Items that end, reroll or derail the run, or need the story to work.
local BANNED = { [127]=1, [258]=1, [283]=1, [284]=1, [422]=1, [475]=1, [482]=1, [490]=1, [622]=1, [628]=1, [636]=1, [668]=1, [721]=1 }

-- Active items that would leave the boss room, change the character, rewind, kill the run or glitch: never given.
local BANNED_ACTIVE = { [44]=1, [84]=1, [283]=1, [284]=1, [326]=1, [396]=1, [419]=1, [437]=1, [481]=1, [489]=1, [550]=1, [551]=1, [552]=1, [577]=1,
  [580]=1, [631]=1, [638]=1, [703]=1, [710]=1, [711]=1, [713]=1, [714]=1, [715]=1, [722]=1 }

local job, teleportAt, msg, msgUntil = nil, nil, nil, 0
local active, activeName -- the BOSSFALL fight of this run, until it is won

local function pickItems(rng, n)
  local cfg, pool = Isaac.GetItemConfig(), {}
  for id = 1, cfg:GetCollectibles().Size - 1 do
    local it = cfg:GetCollectible(id)
    if it and not it.Hidden and not BANNED[id] and it.Type ~= ItemType.ITEM_ACTIVE
      and not it:HasTags(ItemConfig.TAG_QUEST) and (not it.IsAvailable or it:IsAvailable()) then
      pool[#pool + 1] = id
    end
  end
  local out = {}
  for _ = 1, math.min(n, #pool) do out[#out + 1] = table.remove(pool, rng:RandomInt(#pool) + 1) end
  return out
end

-- One random active item, of the game itself: what a mod's item does is unknown.
local function pickActive(rng)
  local cfg, pool = Isaac.GetItemConfig(), {}
  for id = 1, CollectibleType.NUM_COLLECTIBLES - 1 do
    local it = cfg:GetCollectible(id)
    if it and not it.Hidden and not BANNED[id] and not BANNED_ACTIVE[id] and it.Type == ItemType.ITEM_ACTIVE
      and not it:HasTags(ItemConfig.TAG_QUEST) and (not it.IsAvailable or it:IsAvailable()) then
      pool[#pool + 1] = it
    end
  end
  return pool[rng:RandomInt(#pool) + 1]
end

-- Is this room the drawn boss's room?
local function isTarget(b, d)
  if not (d and d.Data and d.Data.Type == RoomType.ROOM_BOSS) then return false end
  local sub = d.Data.Subtype
  if b.sub == 70 then return sub == 70 or d.Data.Shape == RoomShape.ROOMSHAPE_2x2 end -- Delirium's room is the big one
  if b.sub then return sub == b.sub end
  return sub ~= b.notSub
end

local function bossRoom(b)
  local rooms = Game():GetLevel():GetRooms()
  for i = 0, rooms.Size - 1 do
    local d = rooms:Get(i)
    if isTarget(b, d) then return d.SafeGridIndex end
  end
end

-- Result of the fight: tell BOSSFALL through our data file (the app watches it, validates and closes the game).
local function report(result, text)
  mod:SaveData(json.encode({ [result] = activeName }))
  active, activeName = nil, nil
  msg, msgUntil = text, Isaac.GetFrameCount() + 600
end
local function won() report("done", "BOSSFALL : boss vaincu ! Validation...") end

-- Real game over only (fires after every extra life is used up).
mod:AddCallback(ModCallbacks.MC_POST_GAME_END, function(_, gameOver)
  if active and gameOver then report("lost", "BOSSFALL : perdu...") end
end)

mod:AddCallback(ModCallbacks.MC_PRE_SPAWN_CLEAN_AWARD, function()
  if active and not active.beast and isTarget(active, Game():GetLevel():GetCurrentRoomDesc()) then won() end
end)

mod:AddCallback(ModCallbacks.MC_POST_ENTITY_KILL, function(_, e)
  if active and active.beast and e.Variant == 0 then won() end
end, EntityType.ENTITY_BEAST)

-- The four horsemen (Famine, Pestilence, War, Death) come before the Beast: each dies as soon as it can be hit.
local HORSEMEN = { [10] = true, [20] = true, [30] = true, [40] = true }
mod:AddCallback(ModCallbacks.MC_NPC_UPDATE, function(_, e)
  if active and active.beast and HORSEMEN[e.Variant] and not e:IsDead() and e:IsVulnerableEnemy() then e:Kill() end
end, EntityType.ENTITY_BEAST)

mod:AddCallback(ModCallbacks.MC_POST_GAME_STARTED, function(_, continued)
  -- A new run while a fight is on = the fight is lost. Instant-respawn mods (Return by Death) "restart" on death
  -- before any game over fires; a manual restart is a give-up. Return: the report must stay in the data file.
  if active and not continued then report("lost", "BOSSFALL : perdu...") return end
  if continued or not mod:HasData() then return end
  local ok, req = pcall(json.decode, mod:LoadData())
  local b = ok and req and BOSSES[req.boss]
  -- Only for a game launched from BOSSFALL: an old request (BOSSFALL closed, game relaunched later) is dropped.
  if not b or (req["until"] and os and os.time and os.time() > req["until"]) then mod:RemoveData(); return end
  mod:RemoveData()
  job, active, activeName = b, b, req.boss
  local rng = RNG(); rng:SetSeed(req.seed or Random() + 1, 35) -- the app's number: the same gear for a whole attempt
  local p = Isaac.GetPlayer(0)
  local who = CHARACTERS[rng:RandomInt(#CHARACTERS) + 1]
  p:ChangePlayerType(who)
  -- Tainted characters live off their pocket item (Bag of Crafting, Flip, Abyss...). Switching type
  -- doesn't hand it out; REPENTOGON knows each character's pocket item.
  -- shortcut: without REPENTOGON tainted characters start without it; hardcode the ids if friends play without it.
  if EntityConfig and EntityConfig.GetPlayer then
    local conf = EntityConfig.GetPlayer(who)
    local pocket = conf and conf.GetPocketActive and conf:GetPocketActive()
    if pocket and pocket > 0 then p:SetPocketActiveItem(pocket, ActiveSlot.SLOT_POCKET, false) end
  end
  for _, id in ipairs(pickItems(rng, b.n)) do p:AddCollectible(id, 0, true) end
  local use = pickActive(rng)
  p:AddCollectible(use.ID, use.MaxCharges, true) -- charged
  if SOUL_ONLY[who] then p:AddSoulHearts(2 * b.hearts)
  elseif BONE[who] then p:AddBoneHearts(b.hearts)
  elseif not NO_HEARTS[who] then p:AddMaxHearts(2 * b.hearts, true) end
  p:AddHearts(24)
  p:AddCoins(15); p:AddBombs(5); p:AddKeys(3)
  if req.boss == "Mega Satan" then p:AddCollectible(CollectibleType.COLLECTIBLE_KEY_PIECE_1); p:AddCollectible(CollectibleType.COLLECTIBLE_KEY_PIECE_2) end
  if b.beast then p:AddCollectible(CollectibleType.COLLECTIBLE_DOGMA) end -- flight, as after the real Dogma
  msg, msgUntil = "BOSSFALL : " .. req.boss, Isaac.GetFrameCount() + 240
  Isaac.ExecuteCommand("stage " .. b.stage)
  teleportAt = Isaac.GetFrameCount() + 15 -- let the new floor settle before moving rooms
end)

mod:AddCallback(ModCallbacks.MC_POST_UPDATE, function()
  if not job or not teleportAt or Isaac.GetFrameCount() < teleportAt then return end
  local b = job
  job, teleportAt = nil, nil
  if b.go then Isaac.ExecuteCommand("goto " .. b.go) return end
  local idx = bossRoom(b)
  if idx then Game():StartRoomTransition(idx, Direction.NO_DIRECTION, RoomTransitionAnim.TELEPORT) end
end)

mod:AddCallback(ModCallbacks.MC_POST_RENDER, function()
  if msg and Isaac.GetFrameCount() < msgUntil then Isaac.RenderText(msg, 60, 40, 1, 0.3, 0.3, 1) end
end)
