// BOSSFALL for Hollow Knight (BepInEx 5 plugin).
// The app writes BepInEx/plugins/BossFall/request.json = {"boss": "...", "until": unixSeconds[, "autotest": "win"|"lose"]}.
// At the title screen the plugin starts a throwaway Godseeker game (fresh PlayerData, random loadout balanced for the boss)
// that wakes up straight in the boss's Godhome arena. Every save is blocked while it runs: the player's files never change.
// Win / lose is written to result.json = {"done": boss} / {"lost": boss}, then the game closes.
using System;
using System.Collections;
using System.IO;
using System.Text.RegularExpressions;
using BepInEx;
using HarmonyLib;
using UnityEngine;

namespace BossFall
{
	[BepInPlugin("bossfall.hollowknight", "BOSSFALL", "1.0.0")]
	public class Plugin : BaseUnityPlugin
	{
		internal static bool Active;   // a BOSSFALL fight is set up: saving is off
		internal static string boss, scene, autotest;
		internal static Plugin inst;
		bool started, arrived, reported, testing;
		float nextLog;

		// BOSSFALL_DIR: the self-test keeps each fight in its own folder.
		static readonly string Dir = Environment.GetEnvironmentVariable("BOSSFALL_DIR") ?? Path.Combine(Paths.PluginPath, "BossFall");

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
			if (long.TryParse(Num(json, "until"), out long until) && Now() > until) { Log("request expired"); return; }
			if (boss == null || !Fights.All.TryGetValue(boss, out scene)) { Log("unknown boss " + boss); return; }
			Active = true;
			if (Num(json, "noAchievements") == "1") Log("achievements blocked: " + NoAchievements.Block());
			new Harmony("bossfall.hollowknight").PatchAll(typeof(Hooks));
			Log("request " + boss + " -> " + scene + (autotest != null ? " autotest=" + autotest : ""));
		}

		// Own log file: the game turns Debug.Log off, and BepInEx loses its buffer when the game is killed.
		internal static void Log(string s) { try { File.AppendAllText(Path.Combine(Dir, "log.txt"), DateTime.Now.ToString("HH:mm:ss ") + s + "\n"); } catch { } }
		static long Now() => (long)(DateTime.UtcNow - new DateTime(1970, 1, 1)).TotalSeconds;
		static string Str(string j, string k) { var m = Regex.Match(j, "\"" + k + "\"\\s*:\\s*\"((?:[^\"\\\\]|\\\\.)*)\""); return m.Success ? Regex.Unescape(m.Groups[1].Value) : null; }
		static string Num(string j, string k) { var m = Regex.Match(j, "\"" + k + "\"\\s*:\\s*(-?\\d+)"); return m.Success ? m.Groups[1].Value : null; }

		// Called by GameManager.Update (Hooks.Tick): the game destroys BepInEx's own object while booting, so Update/StartCoroutine
		// of this component never run. Coroutines go through the GameManager.
		internal void Tick()
		{
			if (reported) return;
			if (autotest != null) AudioListener.volume = 0f; // self-test runs in silence
			var gm = GameManager.instance;
			if (autotest != null && Time.realtimeSinceStartup > nextLog) { nextLog = Time.realtimeSinceStartup + 5f; Log("state " + gm.gameState + " " + gm.sceneName + " transition=" + gm.IsInSceneTransition); }
			if (!started) {
				// MAIN_MENU in a real game; the windowless self-test may never leave INACTIVE on the title scene.
				if (gm.sceneName != "Menu_Title" || gm.IsInSceneTransition || Time.timeSinceLevelLoad < 2f) return;
				if (gm.gameState != GlobalEnums.GameState.MAIN_MENU && autotest == null) return;
				started = true;
				var pd = gm.playerData;
				pd.Reset();
				gm.sceneData.Reset();
				pd.AddGGPlayerDataOverrides(); // Godseeker mode: every ability, Godhome map zone
				Seed();
				Loadout.Give(pd, boss);
				UnityEngine.Random.InitState(Environment.TickCount); // the fight itself stays random
				pd.respawnScene = scene; pd.respawnMarkerName = "BossFall Spawn"; pd.respawnType = 0;
				// What a Hall of Gods statue does before loading its arena (attuned level); the win is counted when every boss dies.
				BossSceneController.SetupEvent = self => {
					self.BossLevel = 0;
					self.DreamReturnEvent = "DREAM RETURN";
					self.OnBossesDead += () => Report(true);
				};
				Log("loading " + scene);
				gm.ContinueGame(); // respawn point: the arena (Hooks.Spawn)
				return;
			}
			if (reported || arrived) return;
			if (gm.IsInSceneTransition || gm.sceneName != scene) return;
			arrived = true;
			Log("arrived " + gm.sceneName + " bossScene=" + BossSceneController.IsBossScene);
			if (autotest != null && !testing) { testing = true; gm.StartCoroutine(SelfTest()); }
		}

		// The app's self-test: kills every boss of the arena ("win") or the Knight ("lose").
		IEnumerator SelfTest()
		{
			yield return new WaitForSeconds(8f);
			var hc = HeroController.instance;
			Log("hero at " + hc.transform.position + " hp " + gm0().playerData.health + "/" + gm0().playerData.maxHealth + " input=" + hc.acceptingInput);
			if (autotest == "lose") { hc.StartCoroutine(Traverse.Create(hc).Method("Die").GetValue<IEnumerator>()); yield break; }
			// Real nail hits on every enemy of the arena, from every side: phases, stuns and special deaths play out as in a fight.
			for (int i = 0; !reported; i++) {
				hc.playerData.isInvincible = true;
				var log = "";
				foreach (var h in FindObjectsOfType<HealthManager>()) {
					// Uumuu can only be hurt after a small jellyfish blew up on it
					if (h.name.StartsWith("Lil Jellyfish") && GameObject.Find("Mega Jellyfish GG") is GameObject uumuu) { bool there = (h.transform.position - uumuu.transform.position).sqrMagnitude < 4f; h.transform.position = uumuu.transform.position; if (!there) continue; } // blown up at the next hit, once it really is there
					if (i % 20 == 0) log += " " + h.name + ":" + h.hp + (boss == "Absolute Radiance" ? " @" + PlayMakerFSM.FindFsmOnGameObject(h.gameObject, "Control")?.ActiveStateName + " y=" + hc.transform.position.y : "");
					if (boss == "Absolute Radiance" && !Climb(h, hc)) continue;
					if (h.hp <= 0 && i % 60 != 59) continue; // dying: hitting on restarts Grimm's death scene for ever
					try { h.Hit(new HitInstance { Source = hc.gameObject, AttackType = AttackTypes.Nail, DamageDealt = 60, Direction = i % 4 * 90, Multiplier = 1f, MagnitudeMultiplier = 0f, IgnoreInvulnerable = true }); }
					catch (Exception e) { Log(h.name + ": " + e.Message); }
				}
				if (i % 20 == 0) Log("hit " + i + log);
				yield return new WaitForSeconds(0.25f);
			}
		}

		// Absolute Radiance waits for the Knight to climb twice, then for one last nail hit. False: no hit now.
		static bool Climb(HealthManager h, HeroController hc)
		{
			string phase = PlayMakerFSM.FindFsmOnGameObject(h.gameObject, "Phase Control")?.ActiveStateName;
			var control = PlayMakerFSM.FindFsmOnGameObject(h.gameObject, "Control");
			if (phase == "Stun 1") { // the platforms are there: up to the second arena
				var top = GameObject.Find("Phase2 Detector");
				if (top != null) hc.transform.position = top.transform.position;
				return false;
			}
			if (phase != "Set Ascend") return true;
			if (control.ActiveStateName == "Death Ready") control.SendEvent("FINAL HIT");
			if (control.ActiveStateName == "Ascend Cast" || hc.transform.position.y > 100f) hc.transform.position = new Vector3(62.9f, 156f, hc.transform.position.z);
			return hc.transform.position.y > 152f && control.ActiveStateName != "Ascend Cast" && h.hp > 720;
		}

		static GameManager gm0() => GameManager.instance;

		internal void Report(bool won)
		{
			if (reported) return;
			reported = true;
			Directory.CreateDirectory(Dir);
			File.WriteAllText(Path.Combine(Dir, "result.json"), "{\"" + (won ? "done" : "lost") + "\": \"" + boss.Replace("\"", "\\\"") + "\"}");
			Log((won ? "won " : "lost ") + boss);
			gm0().StartCoroutine(Quit());
		}

		IEnumerator Quit()
		{
			yield return new WaitForSecondsRealtime(3f);
			Application.Quit();
		}
	}

	static class Hooks
	{
		[HarmonyPatch(typeof(GameManager), "Update"), HarmonyPostfix]
		static void Tick() { if (Plugin.Active) Plugin.inst.Tick(); }

		// While a BOSSFALL fight runs, nothing is ever written to the player's save files.
		[HarmonyPatch(typeof(GameManager), "SaveGame", new[] { typeof(int), typeof(Action<bool>) }), HarmonyPrefix]
		static bool Save(Action<bool> callback) { if (!Plugin.Active) return true; callback?.Invoke(true); return false; }

		// The throwaway game wakes up inside the arena, where the Hall of Gods drops the Knight in.
		[HarmonyPatch(typeof(HeroController), "LocateSpawnPoint"), HarmonyPostfix]
		static void Spawn(ref Transform __result)
		{
			if (!Plugin.Active || (__result != null && __result.name != "BossFall Spawn")) return;
			var gate = GameObject.Find("door_dreamEnter");
			if (gate == null) { Plugin.Log("door_dreamEnter not found in " + GameManager.instance.sceneName); return; }
			var spot = GameObject.Find("BossFall Spawn") ?? new GameObject("BossFall Spawn");
			spot.transform.position = gate.transform.position;
			__result = spot.transform;
		}

		// The Knight dies (in Godhome it is a dream death): the fight is lost.
		[HarmonyPatch(typeof(HeroController), "Die"), HarmonyPrefix]
		static void Dying() { if (Plugin.Active) Plugin.inst.Report(false); }
	}
}
