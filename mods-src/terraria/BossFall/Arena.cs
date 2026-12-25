using System;
using Microsoft.Xna.Framework;
using Terraria;
using Terraria.ID;

namespace BossFall
{
	// The arena: everything around the player is cleared, a flat solid floor is laid, with rows of wood platforms, torches and campfires.
	// The floor is made of the biome's own blocks, so the boss never enrages or flees for being out of its biome. The world is thrown away after.
	public static class Arena
	{
		const int Edge = 3; // thickness of the floor (and of the walls and roof underground)

		// Half width, height, floor block, and for a closed room underground the wall behind (Golem and Plantera need it).
		static (int half, int height, ushort block, ushort wall) Shape(Place p) => p switch {
			Place.Corruption => (200, 60, TileID.Ebonstone, 0),
			Place.Crimson => (200, 60, TileID.Crimstone, 0),
			Place.Jungle => (200, 60, TileID.JungleGrass, 0),
			Place.Hallow => (200, 60, TileID.Pearlstone, 0),
			Place.Ocean => (160, 60, TileID.WoodBlock, 0), // over the water, without leaving the ocean
			Place.Underworld => (Main.maxTilesX, 45, TileID.Ash, 0), // the Wall of Flesh crosses the whole world
			Place.UndergroundJungle => (130, 90, TileID.JungleGrass, WallID.JungleUnsafe),
			Place.Temple => (100, 60, TileID.LihzahrdBrick, WallID.LihzahrdBrickUnsafe),
			_ => (200, 60, TileID.Dirt, 0),
		};

		// The free space (last row: the player's feet), kept inside the world.
		static Rectangle Inside(Point feet, Place p)
		{
			var s = Shape(p);
			int left = Math.Max(50, feet.X - s.half), right = Math.Min(Main.maxTilesX - 50, feet.X + s.half), top = Math.Max(50, feet.Y - s.height);
			return new Rectangle(left, top, right - left + 1, feet.Y - top + 1);
		}

		// How good a place is for Plantera's room: jungle around, and never into the temple.
		public static int JungleScore(Point feet)
		{
			var r = Inside(feet, Place.UndergroundJungle); int n = 0;
			for (int x = r.Left; x < r.Right; x += 5) for (int y = r.Top; y < r.Bottom; y += 5) {
				var t = Framing.GetTileSafely(x, y);
				if (t.WallType == WallID.LihzahrdBrickUnsafe) return -1;
				if (t.HasTile && (t.TileType == TileID.JungleGrass || t.TileType == TileID.Mud)) n++;
			}
			return n;
		}

		public static void Build(Point feet, Place place)
		{
			var s = Shape(place); var r = Inside(feet, place); bool closed = s.wall != 0;
			for (int x = r.Left - (closed ? Edge : 0); x < r.Right + (closed ? Edge : 0); x++)
				for (int y = r.Top - (closed ? Edge : 0); y < r.Bottom + Edge; y++) {
					var t = Main.tile[x, y];
					t.ClearEverything();
					t.WallType = s.wall;
					if (!r.Contains(x, y)) { t.HasTile = true; t.TileType = s.block; }
				}
			WorldGen.RangeFrame(r.Left - Edge - 1, r.Top - Edge - 1, r.Right + Edge + 1, r.Bottom + Edge + 1);
			int placed = 0, torches = 0, fires = 0, row = 0;
			for (int y = feet.Y + 1; y > r.Top + 8; y -= 10, row++) {
				if (y <= feet.Y) for (int x = r.Left + 4; x < r.Right - 4; x++) if (WorldGen.PlaceTile(x, y, TileID.Platforms, mute: true)) placed++;
				// Campfires on every level (regen everywhere), shifted from one to the next; before the torches, which take what is left.
				for (int x = r.Left + 14 + row % 2 * 20; x < r.Right - 6; x += 40) {
					WorldGen.PlaceTile(x, y - 1, TileID.Campfire, mute: true);
					if (Main.tile[x, y - 1].TileType == TileID.Campfire && Main.tile[x, y - 1].HasTile) fires++;
				}
				for (int x = r.Left + 10; x < r.Right - 4; x += 15) {
					if (!closed) Main.tile[x, y - 1].WallType = WallID.Wood; // a torch needs something to hang on
					if (WorldGen.PlaceTile(x, y - 1, TileID.Torches, mute: true)) torches++;
				}
			}
			BossFall.Log($"arena {place}: {r.Width} x {r.Height}, {placed} platforms, {torches} torches, {fires} campfires, expert {Main.expertMode}, master {Main.masterMode}");
		}
	}
}
