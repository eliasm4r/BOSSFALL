using System.Collections.Generic;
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
			Debug.Log($"[BOSSFALL] loadout {boss}: masks {masks}, needle +{pd.nailUpgrades}, silk {pd.silkMax}, brolly {pd.hasBrolly}, walljump {pd.hasWalljump}, clawline {pd.hasHarpoonDash}, double jump {pd.hasDoubleJump}");
		}
	}
}
