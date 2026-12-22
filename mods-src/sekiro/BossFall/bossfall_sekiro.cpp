// BOSSFALL for Sekiro: Shadows Die Twice (1.06), installed as dinput8.dll next to sekiro.exe.
// It forwards DirectInput8Create to the system dinput8.dll and does NOTHING else unless the app left a
// valid request.txt in <game>\BossFall:
//   until <unix seconds> / boss <name> / flag <id> <0|1> / item <category> <id> <qty> / equip <slot> <weapon id> / stats <vitality> <attack> <gourd uses> /
//   kill <entity or -flag> ... (self-test) / reflection <row> / done <reflection flag> <story flag> / autotest <win|lose|look>
// With a request: the save name becomes S0000.bf2 (the app copies the real .sl2 first), and once the
// player is in game the flags and items are set, then the game starts the boss's
// "Reflection of Strength" itself: its own rematch, in the arena, with the story flags it needs in a separate bank.
// Game facts (patterns, offsets) as documented by SoulSplitter and ElaDiDu's Sekiro-Practice-CT.
#include <windows.h>
#include "../../shared/no_achievements.h"
#include <cstdint>
#include <cstdio>
#include <cstring>
#include <string>
#include <vector>
#include <fstream>
#include <sstream>
#include <ctime>

// The app recognises its own dinput8.dll by this text (it never replaces another mod's).
extern "C" __declspec(dllexport) const char BossFallMarker[] = "BOSSFALL for Sekiro";

// ---------- dinput8 forwarding ----------
typedef HRESULT(WINAPI* DI8Create)(HINSTANCE, DWORD, REFIID, LPVOID*, LPUNKNOWN);
static DI8Create RealCreate() {
	static DI8Create f;
	if (!f) {
		char sys[MAX_PATH]; GetSystemDirectoryA(sys, MAX_PATH);
		f = (DI8Create)GetProcAddress(LoadLibraryA((std::string(sys) + "\\dinput8.dll").c_str()), "DirectInput8Create");
	}
	return f;
}
static void Log(const char* fmt, ...);
static volatile bool g_walk; // self-test: stick forward (the Corrupted Monk waits for the player to come)
static volatile bool g_artKeys; // self-test: guard + attack, the combat art
static volatile bool g_autoKeys; // set while an autotest waits for the character to be in game

// The keyboard is read through window messages (lost without focus), so the self-test uses a fake pad:
// XInputGetState (xinput1_3 ordinal 2) answers "pad 0, B, B, A, ... pressed 150 ms every 600 ms" while g_autoKeys
// (B refuses "retry the connection", A picks Continue).
static DWORD WINAPI FakeXGetState(DWORD user, void* st) { // stays plugged in: the game drops a pad that disappears
	if (user != 0) return ERROR_DEVICE_NOT_CONNECTED;
	static DWORD packet; bool down = GetTickCount() % 600 < 150;
	memset(st, 0, 16); // XINPUT_STATE: packet, buttons, triggers, sticks
	*(DWORD*)st = ++packet;
	*(WORD*)((uint8_t*)st + 4) = !down || !(g_autoKeys || g_artKeys) ? 0 : g_artKeys ? (GetTickCount() / 4000 % 2 ? 0x300 : 0x200) : GetTickCount() / 600 % 3 ? 0x2000 : 0x1000; // XINPUT_GAMEPAD_B, _A
	if (g_walk) *(SHORT*)((uint8_t*)st + 10) = 32767; // left stick, up
	return ERROR_SUCCESS;
}
// Self-test in the background: the game believes its window is active.
static HWND WINAPI FakeActive() {
	static HWND own;
	if (!own) EnumWindows([](HWND h, LPARAM) -> BOOL { DWORD pid; GetWindowThreadProcessId(h, &pid); if (pid != GetCurrentProcessId() || !IsWindowVisible(h)) return TRUE; own = h; return FALSE; }, 0);
	return own;
}
// ...but it must not lock the mouse of whoever is using the PC meanwhile.
static BOOL WINAPI NoClip(const RECT*) { return TRUE; }
// Nor may its window ever come to the front: created, shown and moved off screen, at the back, without activation.
static HWND WINAPI BackCreate(DWORD ex, LPCWSTR cls, LPCWSTR name, DWORD style, int, int y, int w, int h, HWND parent, HMENU menu, HINSTANCE inst, LPVOID p) {
	return CreateWindowExW(ex | WS_EX_NOACTIVATE, cls, name, style & ~WS_VISIBLE, -4000, y, w, h, parent, menu, inst, p);
}
static BOOL WINAPI BackShow(HWND h, int cmd) { return ShowWindow(h, cmd == SW_HIDE ? cmd : SW_SHOWNOACTIVATE); }
static BOOL WINAPI BackPos(HWND h, HWND, int, int y, int w, int hh, UINT flags) { return SetWindowPos(h, HWND_BOTTOM, -4000, y, w, hh, (flags | SWP_NOACTIVATE) & ~SWP_NOZORDER); }
// The game grabs the focus and the cursor by itself at start.
static BOOL WINAPI NoFg(HWND) { return TRUE; }
static HWND WINAPI NoFocus(HWND h) { return h; }
static BOOL WINAPI NoCursorPos(int, int) { return TRUE; }
static UINT WINAPI NoInput(UINT n, void*, int) { return n; }
static int WINAPI LogBox(HWND, LPCWSTR text, LPCWSTR, UINT) { Log("message box: %ls", text); return IDOK; }
// Silence from the first frame: FMOD is set to "no sound" (output type 2) and the videos get no sound track.
typedef int(__fastcall* FmodSetOutput)(void*, int);
typedef int(__fastcall* FmodGetSystem)(void*, void**);
typedef int(__fastcall* FmodInit)(void*, int, unsigned, void*, unsigned);
static FmodSetOutput g_setOutput; static FmodGetSystem g_getSystem; static FmodInit g_fmodInit;
static int __fastcall MuteOutput(void* sys, int) { return g_setOutput(sys, 2); }
static int __fastcall MuteInit(void* es, int channels, unsigned flags, void* extra, unsigned evFlags) {
	void* sys = nullptr; int a = g_getSystem(es, &sys), b = sys ? g_setOutput(sys, 2) : -1;
	Log("fmod init: no sound %d %d", a, b);
	if (a || b) ExitProcess(0);
	return g_fmodInit(es, channels, flags, extra, evFlags);
}
static void __stdcall NoTracks(unsigned, unsigned*) {}
static int __stdcall NoBinkSound(void*, void*) { return 0; }
// Every BOSSFALL fight is offline: the character's level and gear are edited, which must never reach the online servers.
static int WINAPI NoDns(const char* host, const char*, const void*, void** res) { Log("dns %s", host ? host : "-"); if (res) *res = nullptr; return 11001; } // WSAHOST_NOT_FOUND
static void* WINAPI NoHost(const char* host) { Log("host %s", host ? host : "-"); return nullptr; }
static int WINAPI NoConnect(size_t, const void* a, int) { auto b = (const uint8_t*)a; Log("connect %d.%d.%d.%d:%d", b[4], b[5], b[6], b[7], b[2] << 8 | b[3]); SetLastError(10051); return -1; } // WSAENETUNREACH
// Replaces one imported function of the game (by name or ordinal); returns the original, null if not imported.
static void* HookImport(const char* dll, const char* name, WORD ord, void* fn) {
	auto base = (uint8_t*)GetModuleHandleA(nullptr);
	auto nt = (IMAGE_NT_HEADERS*)(base + ((IMAGE_DOS_HEADER*)base)->e_lfanew);
	auto& dir = nt->OptionalHeader.DataDirectory[IMAGE_DIRECTORY_ENTRY_IMPORT];
	for (auto d = (IMAGE_IMPORT_DESCRIPTOR*)(base + dir.VirtualAddress); d->Name; d++) {
		if (_stricmp((char*)base + d->Name, dll)) continue;
		auto names = (IMAGE_THUNK_DATA*)(base + (d->OriginalFirstThunk ? d->OriginalFirstThunk : d->FirstThunk));
		auto slots = (IMAGE_THUNK_DATA*)(base + d->FirstThunk);
		for (; names->u1.AddressOfData; names++, slots++) {
			bool byOrd = IMAGE_SNAP_BY_ORDINAL(names->u1.Ordinal);
			if (byOrd ? IMAGE_ORDINAL(names->u1.Ordinal) != ord : strcmp(((IMAGE_IMPORT_BY_NAME*)(base + names->u1.AddressOfData))->Name, name)) continue;
			DWORD prot; VirtualProtect(&slots->u1.Function, sizeof(void*), PAGE_READWRITE, &prot);
			auto old = (void*)slots->u1.Function; slots->u1.Function = (ULONG_PTR)fn;
			VirtualProtect(&slots->u1.Function, sizeof(void*), prot, &prot);
			return old;
		}
	}
	return nullptr;
}
extern "C" HRESULT WINAPI DirectInput8Create(HINSTANCE h, DWORD v, REFIID r, LPVOID* o, LPUNKNOWN u) { return RealCreate()(h, v, r, o, u); }

// ---------- log ----------
static std::string g_dir;
static FILE* g_log;
static void Log(const char* fmt, ...) {
	if (!g_log) return;
	va_list a; va_start(a, fmt);
	SYSTEMTIME t; GetLocalTime(&t);
	fprintf(g_log, "[%02d:%02d:%02d] ", t.wHour, t.wMinute, t.wSecond);
	vfprintf(g_log, fmt, a); fputc('\n', g_log); fflush(g_log);
	va_end(a);
}

// ---------- scan ----------
struct Region { uint8_t* lo; uint8_t* hi; };
static Region Module() {
	auto base = (uint8_t*)GetModuleHandleA(nullptr);
	auto nt = (IMAGE_NT_HEADERS*)(base + ((IMAGE_DOS_HEADER*)base)->e_lfanew);
	return { base, base + nt->OptionalHeader.SizeOfImage };
}
static uint8_t* Scan(const char* pat) {
	std::vector<int> p;
	std::istringstream in(pat);
	for (std::string t; in >> t; ) p.push_back(t[0] == '?' ? -1 : (int)strtol(t.c_str(), nullptr, 16));
	Region r = Module();
	uint8_t* hit = nullptr; int n = 0;
	for (uint8_t* a = r.lo; a + p.size() <= r.hi; a++) {
		MEMORY_BASIC_INFORMATION mbi;
		if (((uintptr_t)a & 0xFFF) == 0 && (!VirtualQuery(a, &mbi, sizeof mbi) || mbi.State != MEM_COMMIT || (mbi.Protect & (PAGE_NOACCESS | PAGE_GUARD)))) { a += 0xFFF; continue; }
		size_t i = 0;
		while (i < p.size() && (p[i] < 0 || a[i] == p[i])) i++;
		if (i == p.size()) { hit = a; n++; }
	}
	if (n != 1) Log("pattern %s: %d matches", pat, n);
	return n == 1 ? hit : nullptr;
}
static uint8_t* Rel(uint8_t* insn) { return insn ? insn + 7 + *(int32_t*)(insn + 3) : nullptr; }
template <class T> static T Rd(const void* p, size_t off = 0) { return p ? *(T*)((uint8_t*)p + off) : T{}; }

// ---------- request ----------
struct Request {
	long long until = 0; std::string boss, autotest; int row = 0; uint32_t done = 0, story = 0;
	std::vector<std::pair<uint32_t, int>> flags;
	struct It { uint32_t id; int qty; }; std::vector<It> items;
	std::vector<std::pair<int, uint32_t>> equip; std::vector<int> kill; int vit = 0, atk = 0, gourd = 0; bool noAch = false;
};
static Request g_req;

static bool ReadRequest() {
	std::ifstream in(g_dir + "\\request.txt");
	if (!in) return false;
	for (std::string line; std::getline(in, line); ) {
		std::istringstream s(line); std::string k; s >> k;
		if (k == "until") s >> g_req.until;
		else if (k == "boss") { std::getline(s, g_req.boss); g_req.boss.erase(0, g_req.boss.find_first_not_of(' ')); }
		else if (k == "reflection") s >> g_req.row;
		else if (k == "done") s >> g_req.done >> g_req.story;
		else if (k == "noachievements") g_req.noAch = true;
		else if (k == "autotest") s >> g_req.autotest;
		else if (k == "flag") { uint32_t id; int v; s >> id >> v; g_req.flags.push_back({ id, v }); }
		else if (k == "equip") { int slot; uint32_t id; s >> slot >> id; g_req.equip.push_back({ slot, id }); }
		else if (k == "stats") s >> g_req.vit >> g_req.atk >> g_req.gourd;
		else if (k == "kill") for (int e; s >> e; ) g_req.kill.push_back(e);
		else if (k == "item") { std::string c; uint32_t id; int q; s >> c >> id >> q; g_req.items.push_back({ (uint32_t)strtoul(c.c_str(), nullptr, 0) | id, q }); }
	}
	in.close();
	DeleteFileA((g_dir + "\\request.txt").c_str()); // consumed once
	return g_req.until >= (long long)time(nullptr);
}
static void Result(const char* key) { // "done" or "lost", the words the app reads
	std::ofstream(g_dir + "\\result.json") << "{\"" << key << "\": \"" << g_req.boss << "\"}";
	Log("result %s %s", key, g_req.boss.c_str());
}

// ---------- files ----------
// Replaces a file name (with its final 0) in the game's strings by one of the same length.
static bool Rename(const wchar_t* from, const wchar_t* to) {
	Region r = Module(); int n = 0; size_t len = wcslen(from) * 2;
	for (uint8_t* a = r.lo; a + len + 2 <= r.hi; a += 2) {
		MEMORY_BASIC_INFORMATION mbi;
		if (((uintptr_t)a & 0xFFF) == 0 && (!VirtualQuery(a, &mbi, sizeof mbi) || mbi.State != MEM_COMMIT || (mbi.Protect & (PAGE_NOACCESS | PAGE_GUARD)))) { a += 0xFFE; continue; }
		if (memcmp(a, from, len + 2)) continue;
		DWORD old; VirtualProtect(a, len, PAGE_READWRITE, &old); memcpy(a, to, len); VirtualProtect(a, len, old, &old); n++;
	}
	Log("%ls -> %ls: %d string(s) patched", from, to, n);
	return n > 0;
}

// ---------- game ----------
static uint8_t *pWorldChr, *pFlags, *pItemMan, *fnSetFlag, *fnGetFlag, *fnGiveItem, *fnWarp, *fnReflect, *pGameMan, *pGameData, *fnSetSlot, *fnItemIndex;
static uint8_t* Player() { return Rd<uint8_t*>(Rd<uint8_t*>(pWorldChr), 0x88); }
static uint8_t* Mod() { return Rd<uint8_t*>(Player(), 0x1FF8); }
static int Hp() { auto d = Rd<uint8_t*>(Mod(), 0x18); return d ? Rd<int32_t>(d, 0x130) : -1; }
static const float* Pos() { auto p = Rd<uint8_t*>(Mod(), 0x68); return p ? (const float*)(p + 0x80) : nullptr; }
static void SetFlag(uint32_t id, int on) { ((void(__fastcall*)(void*, uint32_t, int, int))fnSetFlag)(Rd<void*>(pFlags), id, on, 0); }
static int GetFlag(uint32_t id) { auto m = Rd<void*>(pFlags); return m ? ((int(__fastcall*)(void*, uint32_t, int))fnGetFlag)(m, id, 0) & 1 : -1; }
static void Give(uint32_t id, int qty) { // category in the high bits: 0x4... = goods, 0 = arts, tools and skills
	struct { int count; uint32_t id; int qty, durability; uint8_t pad[0x60]; } list = { 1, id, qty, -1 };
	uint8_t unk[0x128] = {};
	((void(__fastcall*)(void*, void*, void*, void*, void*, int))fnGiveItem)(Rd<void*>(pItemMan), &list, unk, 0, 0, 0);
}
static uint8_t* Pgd() { return Rd<uint8_t*>(Rd<uint8_t*>(pGameData), 8); }
// Slots: 0, 2, 4 = prosthetic tools, 1 = combat art. The slot takes the item's place in the inventory, not its id.
static int Index(uint32_t id) { return ((int(__fastcall*)(void*, const uint32_t*))fnItemIndex)(Rd<uint8_t*>(Pgd(), 0x5B0) + 0x10, &id); }
static bool Equip(int slot, uint32_t id) {
	int index = Index(id);
	if (index < 0 || index > 0xFFFE) { Log("not in the inventory: %u", id); return false; }
	struct { uint8_t pad[0x38]; int index; int more[8]; } e = {}; e.index = index;
	((void(__fastcall*)(int, void*, int))fnSetSlot)(slot, &e, 1);
	bool worn = *(int*)(Pgd() + 0x29C + 4 * slot) == index; // read back from the character
	Log("%s %d: %u (index %d)", worn ? "equipped" : "NOT EQUIPPED", slot, id, index);
	return worn;
}
static uint8_t* At(const char* pat, int ofs) { auto a = Scan(pat); return a ? a + ofs : nullptr; }

static DWORD WINAPI Main(void*) {
	Log("request %s, reflection %d, %zu flags, %zu items", g_req.boss.c_str(), g_req.row, g_req.flags.size(), g_req.items.size());
	for (int i = 0; i < 60 && !(pWorldChr && pFlags && pItemMan && fnSetFlag && fnGetFlag && fnGiveItem && fnWarp && fnReflect && pGameMan && pGameData && fnSetSlot && fnItemIndex); i++) {
		Sleep(2000); // the code is encrypted on disk: found once the game has unpacked itself
		pWorldChr = Rel(Scan("48 8B 35 ? ? ? ? 44 0F 28 18"));
		if (!pWorldChr) continue;
		pFlags = Rel(Scan("48 8B 0D ? ? ? ? 48 89 5C 24 50 48 89 6C 24 58 48 89 74 24 60"));
		pItemMan = Rel(At("45 33 C0 33 D2 48 8B 0D", 5));
		fnSetFlag = At("45 0F B6 E1 45 0F B6 E8 44 8B F2 48 8B E9", -19);
		fnGetFlag = At("8B DA 74 ? E8 ? ? ? ? 4C 8B C0 48 85 C0 74 ? B8 D3 4D 62 10", -13);
		fnGiveItem = At("48 89 58 18 0F 29 70 B8 45 33 ED 44 89 6C 24 44", -48);
		fnReflect = Scan("48 83 EC 48 48 89 5C 24 50 48 8B 1D ? ? ? ? 4C 89 64 24 30 44 8B E2");
		pGameMan = Rel(Scan("48 8B 05 ? ? ? ? 89 88 3C 0C 00 00 C3"));
		if (auto a = Scan("48 8B C4 57 41 54 41 55 41 56 41 57 48 81 EC 90 00 00 00 48 C7 40 90 FE FF FF FF 48 89 58 08 48 89 68 10")) { fnSetSlot = a; pGameData = Rel(a + 0x6D); } // its "mov rax, [GameDataMan]"
		fnItemIndex = Scan("44 8B 02 4C 8B C9 41 83 F8 FF 0F 84 9E 00 00 00 B8 15 3F EF 03 41 8B C8 41 F7 E0");
		fnWarp = At("85 D2 ? ? ? ? ? ? B8 89 B5 F8 14 F7 EB", -25);
	}
	// Its login job never ends without a server: make it take its own "cannot log in" way out (je -> jmp), the game then plays offline.
	if (auto in = At("45 84 E4 0F 84 C4 00 00 00 48 8B 0D", 3)) { DWORD old; VirtualProtect(in, 2, PAGE_EXECUTE_READWRITE, &old); memcpy(in, "\x90\xE9", 2); VirtualProtect(in, 2, old, &old); Log("login refused"); }
	Log("found worldchr %p flags %p items %p setflag %p getflag %p give %p warp %p", pWorldChr, pFlags, pItemMan, fnSetFlag, fnGetFlag, fnGiveItem, fnWarp);
	bool blocked = false;
	while (Hp() <= 0) { if (g_req.noAch) blocked = NoAchievements(); Sleep(500); }
	if (g_req.noAch) Log("achievements blocked: %d", blocked);
	g_autoKeys = false; // in game: stop pressing OK
	Sleep(3000);
	if (auto p = Pos()) Log("in game, hp %d, at %.1f %.1f %.1f", Hp(), p[0], p[1], p[2]);
	if (g_req.autotest == "probe") return 0;
	for (auto& f : g_req.flags) SetFlag(f.first, f.second);
	for (auto& it : g_req.items) { Give(it.id, it.qty); Sleep(100); }
	Sleep(500);
	for (auto& e : g_req.equip) Equip(e.first, e.second);
	if (auto gd = Rd<uint8_t*>(pGameData)) *(int*)(gd + 0x70) = 0; // no New Game + scaling, whatever the save
	if (g_req.vit) { *(int*)(Pgd() + 0x44) = g_req.vit; *(int*)(Pgd() + 0x48) = g_req.atk; }
	SetFlag(g_req.done, 0); // a save that already beat this reflection
	Log("flags and items set");
	((void(__fastcall*)(int, int))fnReflect)(0, 0); // what the idol's menu does: reflection mode, its row (RematchWarpParam), then the trip
	*(int*)(Rd<uint8_t*>(pGameMan) + 0xC3C) = g_req.row;
	((void(__fastcall*)(void*, int, int))fnWarp)(nullptr, 0, g_req.row);
	Log("reflection %d", g_req.row);
	auto bank = [] { return Rd<int>(Rd<uint8_t*>(pFlags), 0x220); }; // 1 = in a reflection
	for (int i = 0; i < 240 && bank() != 1; i++) Sleep(250);
	while (Hp() <= 0) Sleep(250);
	Sleep(4000);
	if (bank() != 1) { Log("not in a reflection"); return 0; }
	if (auto d = Rd<uint8_t*>(Mod(), 0x18)) *(int*)(d + 0x130) = *(int*)(d + 0x134); // the added vitality comes empty
	// The gourd's uses are its quantity (index 256 = first item of the list, 16 bytes each, quantity at 8).
	if (int i = Index(0x40000000 | 3000); g_req.gourd && i >= 256 && i < 0xFFFF) *(int*)(Rd<uint8_t*>(Rd<uint8_t*>(Pgd(), 0x5B0), 0x18) + 16 * (i - 256) + 8) = g_req.gourd;
	g_artKeys = g_req.autotest == "art"; g_walk = g_req.autotest == "win";
	if (auto p = Pos()) Log("after travel, hp %d, at %.1f %.1f %.1f, already beaten: %d", Hp(), p[0], p[1], p[2], GetFlag(g_req.done));
	// Won = the boss's own "beaten" flag of the reflection; lost = back from the reflection without it
	// (a death that a resurrection can still save is not a loss, giving up from the menu is one).
	int before[64] = {}; bool was = GetFlag(g_req.done) == 1, was2 = !g_req.story || GetFlag(g_req.story) == 1;
	for (DWORD t0 = GetTickCount(), last = t0; ; Sleep(100)) {
		// The story flag is only given for the Divine Dragon: the reflection one comes after a last scene, too late.
		if (bank() == 1 && ((!was && GetFlag(g_req.done) == 1) || (!was2 && GetFlag(g_req.story) == 1))) { Result("done"); return 0; }
		if (bank() == 0) { Log("left the reflection, hp %d, beaten: %d", Hp(), GetFlag(g_req.done)); Sleep(3000); Log("beaten: %d", GetFlag(g_req.done)); Result(GetFlag(g_req.done) == 1 ? "done" : "lost"); return 0; }
		if (g_req.autotest.empty()) continue;
		static int anim; int now = Rd<int>(Rd<uint8_t*>(Mod(), 0x10), 0x20);
		if (g_artKeys && now != anim) Log("%s: animation %d", GetTickCount() / 4000 % 2 ? "art" : "attack", anim = now);
		for (int i = 0; i < 64; i++) { int v = GetFlag(9300 + i); if (v != before[i]) Log("flag %d = %d", 9300 + i, v); before[i] = v; }
		if (auto d = Rd<uint8_t*>(Mod(), 0x18); d && g_req.autotest == "win" && Hp() > 0) *(int*)(d + 0x130) = *(int*)(d + 0x134); // stands still: must outlive the boss
		if (GetTickCount() - last < 6000) continue;
		last = GetTickCount();
		if (g_req.autotest == "lose") { *(int*)(Rd<uint8_t*>(Mod(), 0x18) + 0x130) = 0; Log("self-test: dead"); }
		static size_t phase;
		if (g_req.autotest == "win" && !g_req.kill.empty()) { int e = g_req.kill[phase++ % g_req.kill.size()]; if (e < 0) SetFlag(-e, 1); else ((void(__fastcall*)(int, int))(Module().lo + 0x751F20))(e, 1); Log("self-test: %s %d", e < 0 ? "flag" : "kill", abs(e)); }
	}
	return 0;
}

BOOL WINAPI DllMain(HINSTANCE h, DWORD reason, void*) {
	if (reason != DLL_PROCESS_ATTACH) return TRUE;
	char path[MAX_PATH]; GetModuleFileNameA(h, path, MAX_PATH);
	g_dir = path; g_dir.resize(g_dir.find_last_of("\\/")); g_dir += "\\BossFall";
	if (!ReadRequest()) return TRUE; // normal launch: plain dinput8, nothing else
	g_log = _fsopen((g_dir + "\\bossfall.log").c_str(), "w", _SH_DENYNO);
	if (!g_req.autotest.empty()) { // nothing seen, heard or grabbed: all of it, or the game is closed before its first frame
		struct { const char *dll, *name; WORD ord; void* fn; void** old; } hooks[] = {
			{ "XINPUT1_3.dll", "", 2, FakeXGetState },
			{ "USER32.dll", "ClipCursor", 0, NoClip }, { "USER32.dll", "SetCursorPos", 0, NoCursorPos }, { "USER32.dll", "SendInput", 0, NoInput },
			{ "USER32.dll", "GetForegroundWindow", 0, FakeActive }, { "USER32.dll", "GetActiveWindow", 0, FakeActive },
			{ "USER32.dll", "SetForegroundWindow", 0, NoFg }, { "USER32.dll", "SetFocus", 0, NoFocus }, { "USER32.dll", "SetActiveWindow", 0, NoFocus },
			{ "USER32.dll", "CreateWindowExW", 0, BackCreate }, { "USER32.dll", "ShowWindow", 0, BackShow }, { "USER32.dll", "SetWindowPos", 0, BackPos },
			{ "USER32.dll", "MessageBoxW", 0, LogBox },
			{ "fmodex64.dll", "?setOutput@System@FMOD@@QEAA?AW4FMOD_RESULT@@W4FMOD_OUTPUTTYPE@@@Z", 0, MuteOutput, (void**)&g_setOutput },
			{ "fmod_event64.dll", "?init@EventSystem@FMOD@@QEAA?AW4FMOD_RESULT@@HIPEAXI@Z", 0, MuteInit, (void**)&g_fmodInit },
			{ "bink2w64.dll", "BinkSetSoundTrack", 0, NoTracks }, { "bink2w64.dll", "BinkSetSoundSystem", 0, NoBinkSound },
		};
		bool ok = true;
		for (auto& k : hooks) { void* o = HookImport(k.dll, k.name, k.ord, k.fn); if (k.old) *k.old = o; if (!o) { ok = false; Log("no hook: %s %s", k.dll, k.name); } }
		g_getSystem = (FmodGetSystem)GetProcAddress(GetModuleHandleA("fmod_event64.dll"), "?getSystemObject@EventSystem@FMOD@@QEAA?AW4FMOD_RESULT@@PEAPEAVSystem@2@@Z");
		ok = ok && g_getSystem && Rename(L"GraphicsConfig.xml", L"GraphicsConfig.bf2"); // windowed copy written by the autotest
		if (!ok) { Log("autotest refused"); TerminateProcess(GetCurrentProcess(), 1); }
		g_autoKeys = true;
	}
	if (!HookImport("WS2_32.dll", "getaddrinfo", 0, NoDns)) { Log("cannot keep the game offline: nothing is changed"); return TRUE; }
	HookImport("WS2_32.dll", "gethostbyname", 0, NoHost); HookImport("WS2_32.dll", "connect", 0, NoConnect);
	if (!Rename(L".sl2", L".bf2")) { Log("save name not found: nothing is changed"); return TRUE; }
	CreateThread(nullptr, 0, Main, nullptr, 0, nullptr);
	return TRUE;
}
