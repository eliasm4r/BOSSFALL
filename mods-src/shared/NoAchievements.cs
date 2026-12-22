// Option "no achievements" of the app ("noAchievements" in request.json): Steam is never told about an unlock or a stat.
// Shared by the BepInEx mods (linked in their .csproj). Works on Steamworks.NET, which all these games use.
using System;
using System.Reflection;
using HarmonyLib;

namespace BossFall
{
	static class NoAchievements
	{
		static bool Ignore(ref bool __result) { __result = true; return false; } // "done", so the game does not retry

		// Returns how many functions are blocked (0: this copy of the game has no Steam).
		internal static int Block()
		{
			int n = 0;
			Harmony h = new Harmony("bossfall.noachievements");
			HarmonyMethod ignore = new HarmonyMethod(typeof(NoAchievements).GetMethod("Ignore", BindingFlags.NonPublic | BindingFlags.Static));
			Type stats = AccessTools.TypeByName("Steamworks.SteamUserStats");
			if (stats == null) return 0;
			foreach (MethodInfo m in stats.GetMethods(BindingFlags.Public | BindingFlags.Static))
				if ((m.Name == "SetAchievement" || m.Name == "SetStat" || m.Name == "StoreStats") && m.ReturnType == typeof(bool)) { h.Patch(m, ignore); n++; }
			return n;
		}
	}
}
