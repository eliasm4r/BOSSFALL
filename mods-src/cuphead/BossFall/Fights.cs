using System.Collections.Generic;

namespace BossFall
{
	public class Fight
	{
		public Levels Level;
		public int Isle;     // loadout tier: 1, 2, 3 (Inkwell Hell counts as 3), 4 = DLC
		public bool Plane;   // shoot'em up fight: the game picks the plane weapons itself
		public bool Dlc;
		public Fight(Levels level, int isle, bool plane = false) { Level = level; Isle = isle; Plane = plane; Dlc = isle == 4; }
	}

	public static class Fights
	{
		// Names must match src/bosses.json (Cuphead).
		public static readonly Dictionary<string, Fight> All = new Dictionary<string, Fight> {
			{ "The Root Pack", new Fight(Levels.Veggies, 1) },
			{ "Goopy Le Grande", new Fight(Levels.Slime, 1) },
			{ "Hilda Berg", new Fight(Levels.FlyingBlimp, 1, true) },
			{ "Cagney Carnation", new Fight(Levels.Flower, 1) },
			{ "Ribby and Croaks", new Fight(Levels.Frogs, 1) },
			{ "Baroness Von Bon Bon", new Fight(Levels.Baroness, 2) },
			{ "Djimmi the Great", new Fight(Levels.FlyingGenie, 2, true) },
			{ "Beppi the Clown", new Fight(Levels.Clown, 2) },
			{ "Grim Matchstick", new Fight(Levels.Dragon, 2) },
			{ "Wally Warbles", new Fight(Levels.FlyingBird, 2, true) },
			{ "Rumor Honeybottoms", new Fight(Levels.Bee, 3) },
			{ "Captain Brineybeard", new Fight(Levels.Pirate, 3) },
			{ "Werner Werman", new Fight(Levels.Mouse, 3) },
			{ "Dr. Kahl's Robot", new Fight(Levels.Robot, 3) },
			{ "Cala Maria", new Fight(Levels.FlyingMermaid, 3, true) },
			{ "Sally Stageplay", new Fight(Levels.SallyStagePlay, 3) },
			{ "Phantom Express", new Fight(Levels.Train, 3) },
			{ "King Dice", new Fight(Levels.DicePalaceMain, 3) },
			{ "The Devil", new Fight(Levels.Devil, 3) },
			{ "The Howling Aces", new Fight(Levels.Airplane, 4, true) },
			{ "Esther Winchester", new Fight(Levels.FlyingCowboy, 4) },
			{ "Chef Saltbaker", new Fight(Levels.Saltbaker, 4) },
		};
	}
}
