using System.Collections.Generic;
using UnityEngine;

namespace BossFall
{
	// Random loadout balanced by isle: early bosses get early-game shots and no super, later ones get more.
	// Only released content (the enum also holds cut weapons like arc / exploder / pushback).
	public static class Loadout
	{
		static readonly Weapon[] Isle1 = { Weapon.level_weapon_peashot, Weapon.level_weapon_spreadshot, Weapon.level_weapon_homing, Weapon.level_weapon_bouncer };
		static readonly Weapon[] Isle2 = { Weapon.level_weapon_peashot, Weapon.level_weapon_spreadshot, Weapon.level_weapon_homing, Weapon.level_weapon_bouncer, Weapon.level_weapon_charge, Weapon.level_weapon_boomerang };
		static readonly Weapon[] Dlc = { Weapon.level_weapon_peashot, Weapon.level_weapon_spreadshot, Weapon.level_weapon_homing, Weapon.level_weapon_bouncer, Weapon.level_weapon_charge, Weapon.level_weapon_boomerang, Weapon.level_weapon_crackshot, Weapon.level_weapon_wide_shot, Weapon.level_weapon_upshot };
		static readonly Super[] Supers = { Super.level_super_beam, Super.level_super_invincible, Super.level_super_ghost };
		static readonly Charm[] EarlyCharms = { Charm.charm_health_up_1, Charm.charm_smoke_dash, Charm.charm_parry_plus, Charm.charm_super_builder };
		static readonly Charm[] Charms = { Charm.charm_health_up_1, Charm.charm_health_up_2, Charm.charm_smoke_dash, Charm.charm_parry_plus, Charm.charm_super_builder, Charm.charm_parry_attack };

		static T Pick<T>(T[] a) { return a[Random.Range(0, a.Length)]; }

		public static void Give(Fight f)
		{
			var l = PlayerData.Data.Loadouts.GetPlayerLoadout(PlayerId.PlayerOne);
			var weapons = f.Isle == 1 ? Isle1 : f.Isle == 4 ? Dlc : Isle2;
			l.primaryWeapon = Pick(weapons);
			l.secondaryWeapon = Weapon.None;
			if (f.Isle >= 2) { do { l.secondaryWeapon = Pick(weapons); } while (l.secondaryWeapon == l.primaryWeapon); }
			l.super = f.Isle == 1 ? Super.None : f.Isle == 2 ? Pick(new[] { Super.level_super_beam, Super.level_super_invincible }) : Pick(Supers);
			l.charm = Random.value < (f.Isle == 1 ? 0.5f : 0.8f) ? Pick(f.Isle == 1 ? EarlyCharms : Charms) : Charm.None;
			BepInEx.Logging.Logger.CreateLogSource("BOSSFALL").LogInfo("loadout " + l.primaryWeapon + " / " + l.secondaryWeapon + " / " + l.super + " / " + l.charm);
		}
	}
}
