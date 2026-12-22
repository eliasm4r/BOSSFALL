// Option "no achievements" of the app (request line "noachievements"): Steam is never told about an unlock or a stat.
// Replaces, in this process only, the four functions of the game's ISteamUserStats that send something.
// Shared by the native mods; call it again until it returns true (Steam starts a little after the game).
#pragma once
#include <windows.h>
#include <cstdint>
#include <initializer_list>
static bool __fastcall SteamStatIgnored(void*, const char*, uintptr_t, uintptr_t) { return true; } // "done", so the game does not retry
// Dark Souls Remastered's Steam library has no direct getter: asked the way its own code does.
static void** StatsOfSdk139(HMODULE steam) {
	auto create = (void*(*)(const char*))GetProcAddress(steam, "SteamInternal_CreateInterface");
	auto user = (int(*)())GetProcAddress(steam, "SteamAPI_GetHSteamUser"), pipe = (int(*)())GetProcAddress(steam, "SteamAPI_GetHSteamPipe");
	auto stats = (void**(*)(void*, int, int, const char*))GetProcAddress(steam, "SteamAPI_ISteamClient_GetISteamUserStats");
	if (GetProcAddress(steam, "SteamInternal_FindOrCreateUserInterface") || !create || !user || !pipe || !stats || !user()) return nullptr;
	void* client = create("SteamClient017");
	return client ? stats(client, user(), pipe(), "STEAMUSERSTATS_INTERFACE_VERSION011") : nullptr;
}
static bool NoAchievements() {
	static bool done;
	if (done) return true;
	HMODULE steam = GetModuleHandleA("steam_api64.dll");
	if (!steam) return false;
	// SetStat (int), SetStat (float), SetAchievement, StoreStats. Version 13 dropped the first function of the older ones.
	struct { const char* getter; int shift; } versions[] = { { "", 0 }, { "SteamUserStats", 0 }, { "SteamAPI_SteamUserStats_v011", 0 }, { "SteamAPI_SteamUserStats_v012", 0 }, { "SteamAPI_SteamUserStats_v013", -1 } };
	for (auto& v : versions) {
		auto get = (void**(*)())GetProcAddress(steam, v.getter);
		void** stats = !v.getter[0] ? StatsOfSdk139(steam) : get ? get() : nullptr;
		if (!stats) continue;
		void** table = (void**)*stats;
		for (int i : { 3, 4, 7, 10 }) {
			DWORD old;
			if (!VirtualProtect(&table[i + v.shift], sizeof(void*), PAGE_EXECUTE_READWRITE, &old)) return false;
			table[i + v.shift] = (void*)SteamStatIgnored;
			VirtualProtect(&table[i + v.shift], sizeof(void*), old, &old);
		}
		done = true;
	}
	return done;
}
