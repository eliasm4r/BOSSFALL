using System.Collections.Generic;
using UnityEngine;

namespace BossFall
{
	// Random gear balanced for where the boss sits in the game, on top of Godseeker mode (which unlocks everything):
	// masks, soul vessels, nail, spells and a random set of charms that fits the notches.
	public static class Loadout
	{
		// 0 = Forgotten Crossroads ... 4 = Godhome endgame
		static readonly Dictionary<string, int> Stage = new Dictionary<string, int> {
			{ "False Knight", 0 }, { "Hornet Protector", 0 }, { "Mantis Lords", 1 }, { "Soul Master", 1 }, { "Broken Vessel", 1 },
			{ "Dung Defender", 1 }, { "Nosk", 2 }, { "Watcher Knights", 2 }, { "The Collector", 2 }, { "Uumuu", 2 }, { "Traitor Lord", 2 },
			{ "Grimm", 3 }, { "Sisters of Battle", 4 }, { "Nightmare King Grimm", 4 }, { "Pure Vessel", 4 }, { "Absolute Radiance", 4 },
		};
		// Charms left out: 36 Kingsoul/Void Heart (Godseeker keeps it on), 40 Grimmchild, 23/24/25 fragile ones are fine (unbreakable).
		static readonly HashSet<int> Skip = new HashSet<int> { 36, 40 };

		public static void Give(PlayerData pd, string boss)
		{
			int s = Stage.TryGetValue(boss, out int v) ? v : 2;
			int masks = Mathf.Clamp(5 + s + Random.Range(-1, 1), 5, 9);
			pd.maxHealthBase = masks; pd.maxHealth = masks; pd.health = masks;
			int vessels = Mathf.Clamp(s - 1 + Random.Range(0, 2), 0, 3);
			pd.MPReserveMax = 33 * vessels;
			int nail = Mathf.Clamp(s + Random.Range(-1, 1), 0, 4);
			pd.nailSmithUpgrades = nail; pd.nailDamage = 5 + 4 * nail; pd.honedNail = nail == 4;
			pd.fireballLevel = s >= 3 ? 2 : 1;
			pd.quakeLevel = s >= 3 ? 2 : s >= 1 ? 1 : 0;
			pd.screamLevel = s >= 3 ? 2 : s >= 2 ? 1 : 0;
			pd.hasNailArt = s >= 2; pd.hasCyclone = s >= 2; pd.hasDashSlash = s >= 3; pd.hasUpwardSlash = s >= 3;
			pd.canShadowDash = pd.hasShadowDash = s >= 2;
			// charms: random ones until the notches are full (never overcharmed)
			pd.charmSlots = Mathf.Clamp(3 + 2 * s, 3, 11);
			foreach (int c in new List<int>(pd.equippedCharms)) if (!Skip.Contains(c)) { pd.SetBool("equippedCharm_" + c, false); pd.equippedCharms.Remove(c); }
			var pool = new List<int>();
			for (int c = 1; c <= 40; c++) if (!Skip.Contains(c)) pool.Add(c);
			int used = 0; var names = new List<string>();
			while (pool.Count > 0) {
				int c = pool[Random.Range(0, pool.Count)]; pool.Remove(c);
				int cost = pd.GetInt("charmCost_" + c);
				if (used + cost > pd.charmSlots) continue;
				used += cost; pd.SetBool("equippedCharm_" + c, true); pd.equippedCharms.Add(c); names.Add(c.ToString());
			}
			pd.CalculateNotchesUsed();
			pd.overcharmed = false;
			pd.MPCharge = 0; pd.MPReserve = 0;
			Plugin.Log($"loadout {boss}: masks {masks}, vessels {vessels}, nail +{nail}, spells {pd.fireballLevel}/{pd.quakeLevel}/{pd.screamLevel}, notches {pd.charmSlots}, charms {string.Join(",", names.ToArray())}");
		}
	}
}
