using System.Collections.Generic;
using UnityEngine;
using Q = PickupObject.ItemQuality;

namespace BossFall
{
	// Random guns, items and hearts balanced for the boss's floor, like a run that got there.
	public static class Loadout
	{
		// Item qualities found by then: early floors D/C, late floors B/A/S.
		static Q[] Qualities(int stage)
		{
			if (stage <= 1) return new[] { Q.D, Q.C };
			if (stage <= 3) return new[] { Q.C, Q.B };
			if (stage <= 5) return new[] { Q.B, Q.A };
			return new[] { Q.A, Q.S };
		}

		public static void Give(PlayerController p, int stage)
		{
			var q = Qualities(stage);
			var rng = new System.Random(Random.Range(0, int.MaxValue));
			var taken = new List<int>();
			int guns = 1 + stage / 2 + Random.Range(0, 2), items = stage + Random.Range(0, 2);
			for (int i = 0; i < guns; i++) {
				var g = PickupObjectDatabase.GetRandomGunOfQualities(rng, taken, q);
				if (g == null) continue;
				taken.Add(g.PickupObjectId);
				LootEngine.TryGivePrefabToPlayer(g.gameObject, p, true);
			}
			for (int i = 0; i < items; i++) {
				var it = PickupObjectDatabase.GetRandomPassiveOfQualities(rng, taken, q);
				if (it == null) continue;
				taken.Add(it.PickupObjectId);
				LootEngine.TryGivePrefabToPlayer(it.gameObject, p, true);
			}
			// A run picks up about one heart container per floor.
			float hearts = p.healthHaver.GetMaxHealth() + Mathf.Max(0, stage - 1 + Random.Range(-1, 1));
			p.healthHaver.SetHealthMaximum(hearts);
			p.healthHaver.FullHeal();
			p.healthHaver.Armor += Random.Range(0, 2) + stage / 3;
			Debug.Log("[BOSSFALL] loadout stage " + stage + ": " + guns + " guns, " + items + " items, " + hearts + " hearts, taken " + string.Join(",", taken.ConvertAll(x => x.ToString()).ToArray()));
		}
	}
}
