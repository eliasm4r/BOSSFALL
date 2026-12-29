using System.Collections.Generic;

namespace BossFall
{
	public class Fight
	{
		public string Flow, Prefab, Scene; // the game's own Boss Rush floor for this boss (GameManager.InstantLoadBossRushFloor); Flow null = the normal floor of that scene
		public string Table;               // the boss's room table in BossManager (BossTable_...), case ignored
		public int Stage;                  // 1 = first floor ... 6 = Bullet Hell, sets the loadout
		public Fight(string flow, string prefab, string scene, string table, int stage) { Flow = flow; Prefab = prefab; Scene = scene; Table = table; Stage = stage; }
	}

	public static class Fights
	{
		static Fight Keep(string t) => new Fight("Bossrush_01_Castle", "Base_Castle", "tt_castle", t, 1);
		static Fight Proper(string t) => new Fight("Bossrush_02_Gungeon", "Base_Gungeon", "tt5", t, 2);
		static Fight Mines(string t) => new Fight("Bossrush_03_Mines", "Base_Mines", "tt_mines", t, 3);
		static Fight Hollow(string t) => new Fight("Bossrush_04_Catacombs", "Base_Catacombs", "tt_catacombs", t, 4);
		static Fight Forge(string t) => new Fight("Bossrush_05_Forge", "Base_Forge", "tt_forge", t, 5);

		// Names must match src/bosses.json (Enter the Gungeon).
		public static readonly Dictionary<string, Fight> All = new Dictionary<string, Fight> {
			{ "Bullet King", Keep("BossTable_01_BulletKing") },
			{ "Gatling Gull", Keep("BossTable_01_GatlingGull") },
			{ "Trigger Twins", Keep("BossTable_01_BulletBros") },
			{ "Blobulord", new Fight("Bossrush_01a_Sewer", "Base_Sewer", "tt_sewer", "BossTable_01a_Blobulord", 2) }, // Oubliette
			{ "Beholster", Proper("BossTable_02_Beholster") },
			{ "Ammoconda", Proper("BossTable_02_Bashellisk") },
			{ "Gorgun", Proper("BossTable_02_Meduzi") },
			// Abbey of the True Gun: its Boss Rush floor has a fixed High Priest room, BossFall.cs puts the Old King there
			{ "Old King", new Fight("Bossrush_02a_Cathedral", "Base_Cathedral", "tt_cathedral", "BossTable_04_OldKing", 3) },
			{ "Treadnaught", Mines("BossTable_03_Tank") },
			{ "Cannonbalrog", Mines("BossTable_03_Powderskull") },
			{ "Mine Flayer", Mines("BossTable_03_MineFlayer") },
			{ "Kill Pillars", Hollow("BossTable_04_Statues") },
			{ "Wallmonger", Hollow("BossTable_04_DemonWall") },
			{ "High Priest", Hollow("BossTable_02a_HighPriest") },
			{ "Dragun", Forge("BossTable_05_Dragun") },
			{ "High Dragun", Forge("BossTable_05_Dragun") }, // BossFall.cs makes it turn gold
			// The Rat's Lair itself, not a Boss Rush floor: the rat, its Metal Gear, then the boxing match
			{ "Resourceful Rat", new Fight(null, null, "ss_resourcefulrat", null, 4) },
			{ "Lich", new Fight("Bossrush_06_BulletHell", "Base_BulletHell", "tt_bullethell", "BossTable_06_Lich", 6) },
		};
	}
}
