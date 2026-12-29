using System.Collections.Generic;

namespace BossFall
{
	public class Fight
	{
		public string Scene, Gate;  // scene of the fight and the door the hero walks in from
		public string Flag;         // PlayerData flag the game sets once the boss is beaten (null: watch the boss itself)
		public string Body;         // name of the boss object (its HealthManager death = win when there is no flag)
		public float X, Y;          // where Hornet wakes up (0: a few steps inside the door)
		public Fight(string scene, string gate, string flag, string body, float x = 0f, float y = 0f) { Scene = scene; Gate = gate; Flag = flag; Body = body; X = x; Y = y; }
	}

	public static class Fights
	{
		// Names must match src/bosses.json (Silksong). Scenes and doors come from the game's scene files
		// (objects "Mossbone Mother", "Lace Boss1", "Splinter Queen"...), flags from PlayerData.
		public static readonly Dictionary<string, Fight> All = new Dictionary<string, Fight> {
			{ "Moss Mother", new Fight("Tut_03", "right1", "defeatedMossMother", "Mossbone Mother") },
			{ "Bell Beast", new Fight("Bone_05", "left1", "defeatedBellBeast", "Bone Beast") },
			{ "Lace", new Fight("Bone_East_12", "left1", "defeatedLace1", "Lace Boss1") },
			{ "Fourth Chorus", new Fight("Bone_East_08", "left1", "defeatedSongGolem", "Song Golem") },
			{ "Savage Beastfly", new Fight("Ant_19", "left1", "defeatedBoneFlyerGiant", "Bone Flyer Giant") },
			{ "Sister Splinter", new Fight("Shellwood_18", "left1", "defeatedSplinterQueen", "Splinter Queen") },
			{ "Last Judge", new Fight("Coral_Judge_Arena", "left1", "defeatedLastJudge", "Last Judge") },
			// Inside the arena (58.4 to 89.7), just before the range that starts the fight (62): a gate opened from its other side shuts the door off.
			{ "Trobbio", new Fight("Library_13", "left1", "defeatedTrobbio", "Trobbio", 60.5f, 15f) },
			{ "Widow", new Fight("Belltown_Shrine", "right1", "spinnerDefeated", "Spinner Boss") },
			{ "Grand Mother Silk", new Fight("Cradle_03", "left2", null, "Silk Boss") },
			{ "Phantom", new Fight("Organ_01", "left1", "defeatedPhantom", "Phantom") },
			{ "Moorwing", new Fight("Greymoor_08", "right1", "defeatedVampireGnatBoss", "Vampire Gnat") },
			{ "Lost Lace", new Fight("Abyss_Cocoon", "door_entry", null, "Lost Lace Boss") },
		};
	}
}
