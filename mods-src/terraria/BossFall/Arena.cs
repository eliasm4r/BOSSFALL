using Microsoft.Xna.Framework;
using Terraria;
using Terraria.ID;

namespace BossFall
{
	// A quick wooden arena around the player: three rows of wood platforms and a campfire (regen).
	// Only fills empty tiles, so it never breaks the terrain (or a temple / the underworld).
	public static class Arena
	{
		public static void Build(Point feet)
		{
			int placed = 0;
			for (int row = 1; row <= 3; row++) {
				int y = feet.Y - row * 8;
				for (int x = feet.X - 50; x <= feet.X + 50; x++) {
					if (x < 50 || x > Main.maxTilesX - 50 || y < 50) continue;
					if (!Framing.GetTileSafely(x, y).HasTile && WorldGen.PlaceTile(x, y, TileID.Platforms, mute: true, forced: false, style: 0)) placed++;
				}
			}
			WorldGen.PlaceTile(feet.X + 3, feet.Y, TileID.Campfire, mute: true);
			BossFall.Log($"arena: {placed} platforms");
		}
	}
}
