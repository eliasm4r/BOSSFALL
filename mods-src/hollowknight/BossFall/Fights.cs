using System.Collections.Generic;

namespace BossFall
{
	public static class Fights
	{
		// Names must match src/bosses.json (Hollow Knight). Each fight is its Godhome (Hall of Gods) scene: a closed arena
		// that starts the fight by itself, the same one the player used to reach through Godhome.
		// Not here: "Hollow Knight" and "The Radiance" (the story fights have no Godhome arena) -> launched normally.
		public static readonly Dictionary<string, string> All = new Dictionary<string, string> {
			{ "False Knight", "GG_False_Knight" },
			{ "Hornet Protector", "GG_Hornet_1" },
			{ "Mantis Lords", "GG_Mantis_Lords" },
			{ "Sisters of Battle", "GG_Mantis_Lords_V" },
			{ "Soul Master", "GG_Soul_Master" },
			{ "Broken Vessel", "GG_Broken_Vessel" },
			{ "Dung Defender", "GG_Dung_Defender" },
			{ "Watcher Knights", "GG_Watcher_Knights" },
			{ "Uumuu", "GG_Uumuu" },
			{ "Traitor Lord", "GG_Traitor_Lord" },
			{ "Nosk", "GG_Nosk" },
			{ "The Collector", "GG_Collector" },
			{ "Grimm", "GG_Grimm" },
			{ "Nightmare King Grimm", "GG_Grimm_Nightmare" },
			{ "Pure Vessel", "GG_Hollow_Knight" },
			{ "Absolute Radiance", "GG_Radiance" },
		};
	}
}
