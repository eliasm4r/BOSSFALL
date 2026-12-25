using System.Collections.Generic;
using System.Linq;
using UnityEngine;

namespace BossFall
{
	// Random gear balanced for where the boss sits in the game: masks, needle, silk and the abilities
	// a player normally has by then, give or take one.
	public static class Loadout
	{
		// 0 = Moss Grotto ... 4 = end of Act 3
		static readonly Dictionary<string, int> Stage = new Dictionary<string, int> {
			{ "Moss Mother", 0 }, { "Bell Beast", 0 }, { "Lace", 1 }, { "Fourth Chorus", 1 }, { "Savage Beastfly", 1 },
			{ "Sister Splinter", 1 }, { "Moorwing", 1 }, { "Widow", 1 }, { "Last Judge", 2 }, { "Phantom", 2 },
			{ "Trobbio", 2 }, { "Grand Mother Silk", 3 }, { "Lost Lace", 4 },
		};

		// Random fighting style: one of the crests, its open slots filled with random silk skills and tools. Written straight into the
		// throwaway game: the game's own Unlock() would count for the crest achievements.
		static string Style(PlayerData pd, string boss)
		{
			// The Bell Beast hangs in silk vines that only the Silk Spear cuts: that skill, and a crest that can use it (not the Architect's).
			string must = boss == "Bell Beast" ? "Silk Spear" : null;
			var crests = ToolItemManager.GetAllCrests().Where(c => !c.IsHidden && c.IsBaseVersion && c.name != "Cursed" && c.name != "Cloakless"
				&& (must == null || c.Slots.Any(s => !s.IsLocked && s.Type == ToolItemType.Skill))).ToList();
			if (crests.Count == 0) return "no crest list";
			var crest = crests[Random.Range(0, crests.Count)];
			var left = ToolItemManager.GetAllTools().Where(t => t != null && t.IsCounted).OrderBy(t => t.name == must ? -1f : Random.value).ToList();
			var worn = new List<string>();
			var slots = crest.Slots.Select(s => {
				var tool = s.IsLocked ? null : left.FirstOrDefault(t => t.Type == s.Type);
				if (tool != null) {
					left.Remove(tool); worn.Add(tool.name);
					pd.Tools.SetData(tool.name, new ToolItemsData.Data { IsUnlocked = true, AmountLeft = ToolItemManager.GetToolStorageAmount(tool) });
				}
				return new ToolCrestsData.SlotData { IsUnlocked = !s.IsLocked, EquippedTool = tool != null ? tool.name : "" };
			}).ToList();
			pd.ToolEquips.SetData(crest.name, new ToolCrestsData.Data { IsUnlocked = true, Slots = slots });
			pd.CurrentCrestID = crest.name;
			return $"crest {crest.name} of {crests.Count} ({string.Join(", ", worn)})";
		}

		public static void Give(PlayerData pd, string boss)
		{
			int s = Stage.TryGetValue(boss, out int v) ? v : 2;
			int masks = Mathf.Clamp(5 + s + Random.Range(-1, 2), 5, 10);
			pd.maxHealthBase = masks; pd.maxHealth = masks; pd.health = masks;
			pd.nailUpgrades = Mathf.Clamp(s - 1 + Random.Range(0, 2), 0, 4);
			pd.silkSpoolParts = Mathf.Clamp(s * 2 + Random.Range(0, 2), 0, 18);
			pd.silkMax = 9 + Mathf.Min(s, 4) * 2;
			pd.silk = pd.silkMax;
			// Movement the arenas expect by then; one later ability now and then as a bonus.
			pd.hasDash = true;
			pd.hasBrolly = s >= 1 || Random.value < 0.5f;
			pd.hasWalljump = s >= 1;
			pd.hasHarpoonDash = s >= 2 || (s == 1 && Random.value < 0.4f);
			pd.hasDoubleJump = s >= 3 || (s == 2 && Random.value < 0.4f);
			pd.hasChargeSlash = s >= 2 && Random.value < 0.6f;
			pd.hasNeedolin = s >= 1;
			pd.hasSilkSpecial = true;
			pd.isFirstGame = false; pd.bindCutscenePlayed = true; // on a new game the health and silk stay hidden until the opening scenes are seen
			// The game's own rematch opening: the fight starts by itself, with no Needolin to play (Last Judge) and nothing to talk to (Widow, Trobbio).
			pd.encounteredLastJudge = pd.encounteredSpinner = pd.encounteredTrobbio = true;
			string style = Style(pd, boss);
			Debug.Log($"[BOSSFALL] loadout {boss}: {style}, masks {masks}, needle +{pd.nailUpgrades}, silk {pd.silkMax}, brolly {pd.hasBrolly}, walljump {pd.hasWalljump}, clawline {pd.hasHarpoonDash}, double jump {pd.hasDoubleJump}");
		}
	}
}
