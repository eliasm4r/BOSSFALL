// BOSSFALL for Cuphead (BepInEx 5 plugin).
// The app writes BepInEx/plugins/BossFall/request.json = {"boss": "...", "until": unixSeconds[, "autotest": "win"|"lose"]}.
// Once the player is past the title screen (so their controller is assigned), the plugin loads the boss fight
// directly with a random loadout balanced for that boss, and blocks every save while it runs: the player's
// files never change. Win / lose is written to result.json = {"done": boss} / {"lost": boss}, then the game closes.
using System;
using System.Collections;
using System.Collections.Generic;
using System.IO;
using System.Text.RegularExpressions;
using BepInEx;
using HarmonyLib;
using UnityEngine;

namespace BossFall
{
	[BepInPlugin("bossfall.cuphead", "BOSSFALL", "1.0.0")]
	public class Plugin : BaseUnityPlugin
	{
		internal static bool Active;      // a BOSSFALL fight is set up: saving is off
		static string boss, autotest;
		static Fight fight;
		static Plugin inst;
		bool started, hooked, reported;
		bool dataRequested;

		string Dir { get { return Path.Combine(Paths.PluginPath, "BossFall"); } }

		int seed; // from the app: the same gear for a whole attempt
		void Seed() { if (seed != 0) UnityEngine.Random.InitState(seed); }

		void Awake()
		{
			inst = this;
			string req = Path.Combine(Dir, "request.json");
			if (!File.Exists(req)) return;
			string json = File.ReadAllText(req);
			File.Delete(req); // consumed once
			boss = Str(json, "boss");
			autotest = Str(json, "autotest");
			int.TryParse(Num(json, "seed"), out seed);
			long until;
			if (long.TryParse(Num(json, "until"), out until) && Now() > until) { Logger.LogInfo("request expired"); return; }
			if (boss == null || !Fights.All.TryGetValue(boss, out fight)) { Logger.LogWarning("unknown boss " + boss); return; }
			Active = true;
			if (Num(json, "noAchievements") == "1") Logger.LogInfo("achievements blocked: " + NoAchievements.Block());
			new Harmony("bossfall.cuphead").PatchAll(typeof(NoSave));
			Logger.LogInfo("request " + boss + (autotest != null ? " autotest=" + autotest : ""));
		}

		static long Now() { return (long)(DateTime.UtcNow - new DateTime(1970, 1, 1)).TotalSeconds; }
		static string Str(string j, string k) { var m = Regex.Match(j, "\"" + k + "\"\\s*:\\s*\"((?:[^\"\\\\]|\\\\.)*)\""); return m.Success ? Regex.Unescape(m.Groups[1].Value) : null; }
		static string Num(string j, string k) { var m = Regex.Match(j, "\"" + k + "\"\\s*:\\s*(-?\\d+)"); return m.Success ? m.Groups[1].Value : null; }

		void Update()
		{
			if (!Active) return;
			if (autotest != null) AudioListener.volume = 0f; // self-test runs in silence
			// Start once the player is on the save-slot screen: player one has joined with their controller.
			// The self-test has no player: it starts from the title screen.
			if (!started) {
				string scene = SceneLoader.SceneName;
				if (string.IsNullOrEmpty(scene)) scene = UnityEngine.SceneManagement.SceneManager.GetActiveScene().name; // the first title screen is not loaded through SceneLoader
				// Self-test: nobody presses a key on the title screen, so the saves (read-only here) are loaded for it.
				if (autotest != null && scene == "scene_title" && !PlayerData.Initialized && !dataRequested) { dataRequested = true; PlayerData.Init(ok => Logger.LogInfo("save data loaded: " + ok)); }
				if (!PlayerData.Initialized || SceneLoader.CurrentlyLoading) return;
				if (scene != "scene_slot_select" && !(autotest != null && scene == "scene_title")) return;
				started = true;
				if (fight.Dlc && !DLCManager.DLCEnabled()) { Logger.LogWarning("DLC not installed for " + boss); Active = false; return; }
				Seed();
				Loadout.Give(fight);
				UnityEngine.Random.InitState(Environment.TickCount); // the fight itself stays random
				Level.SetCurrentMode(Level.Mode.Normal);
				Logger.LogInfo("loading " + fight.Level);
				SceneLoader.LoadLevel(fight.Level, SceneLoader.Transition.Iris, SceneLoader.Icon.Hourglass, null);
				return;
			}
			if (!hooked && Level.Current != null && Level.Current.CurrentLevel == fight.Level) {
				hooked = true;
				Level.Current.OnWinEvent += () => Report(true);
				Level.Current.OnLoseEvent += () => Report(false);
				if (autotest != null) StartCoroutine(SelfTest());
			}
		}

		// The app's self-test: wins or loses on its own a few seconds into the fight.
		IEnumerator SelfTest()
		{
			yield return new WaitForSeconds(6f);
			Logger.LogInfo("autotest " + autotest);
			var m = AccessTools.Method(typeof(Level), autotest == "win" ? "zHack_OnWin" : "_OnLose");
			m.Invoke(Level.Current, null);
		}

		void Report(bool won)
		{
			if (reported) return;
			reported = true;
			Directory.CreateDirectory(Dir);
			File.WriteAllText(Path.Combine(Dir, "result.json"), "{\"" + (won ? "done" : "lost") + "\": \"" + boss.Replace("\"", "\\\"") + "\"}");
			Logger.LogInfo((won ? "won " : "lost ") + boss);
			StartCoroutine(Quit());
		}

		IEnumerator Quit()
		{
			yield return new WaitForSecondsRealtime(3f);
			Application.Quit();
		}
	}

	// While a BOSSFALL fight runs, nothing is ever written to the player's save files.
	static class NoSave
	{
		[HarmonyPatch(typeof(PlayerData), "Save"), HarmonyPrefix] static bool Save() { return !Plugin.Active; }
		[HarmonyPatch(typeof(PlayerData), "SaveAll"), HarmonyPrefix] static bool SaveAll() { return !Plugin.Active; }
		[HarmonyPatch(typeof(PlayerData), "SaveCurrentFile"), HarmonyPrefix] static bool SaveCurrent() { return !Plugin.Active; }
	}
}
