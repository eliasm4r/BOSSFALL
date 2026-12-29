// BOSSFALL for Monster Hunter: World (Iceborne, 15.23), installed as dinput8.dll next to MonsterHunterWorld.exe.
// It forwards DirectInput8Create to the system dinput8.dll and does NOTHING else unless the app left a
// valid request.txt in <game>\BossFall:
//   until <unix seconds> / boss <name> / set <weapon class> <weapon id> <head> <chest> <arms> <waist> <legs> <18 decoration ids, 3 for the weapon and each piece, -1 = none> /
//   quest <quest id> <monster id> <quest it comes from, 0 = same> / noachievements / autotest look
// With a request: the game reads the player's save but NOTHING is written to it for the whole session (Steam's storage
// functions are replaced) and no online session can be joined; and as soon as the save is read, before a hunter is
// chosen, every hunter of the save wears the drawn weapon and armor (added to the equipment box, and kept as the loadout "BOSSFALL").
// It also wears a health charm, gets a full item pouch and has eaten. With a quest: the title screen is passed on its own, the hunter leaves
// on the quest from the village, is put in front of the monster, and the end of the quest is written in result.json
// ({ "done": boss } or { "lost": boss }).
// Game facts (addresses, offsets) as documented by SharpPluginLoader (MIT), or read in the running game.
#include <windows.h>
#include <mmdeviceapi.h>
#include <audiopolicy.h>
#include <d3d11.h>
#include "../../shared/no_achievements.h"
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <cstring>
#include <string>
#include <vector>
#include <fstream>
#include <sstream>
#include <ctime>

// The app recognises its own dinput8.dll by this text (it never replaces another mod's).
extern "C" __declspec(dllexport) const char BossFallMarker[] = "BOSSFALL for Monster Hunter: World";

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
extern "C" HRESULT WINAPI DirectInput8Create(HINSTANCE h, DWORD v, REFIID r, LPVOID* o, LPUNKNOWN u) { return RealCreate()(h, v, r, o, u); }

// ---------- log ----------
static std::string g_dir;
static FILE* g_log;
static void Log(const char* fmt, ...) {
	if (!g_log) return;
	va_list a; va_start(a, fmt);
	SYSTEMTIME t; GetLocalTime(&t);
	fprintf(g_log, "[%02d:%02d:%02d.%03d] ", t.wHour, t.wMinute, t.wSecond, t.wMilliseconds);
	vfprintf(g_log, fmt, a); fputc('\n', g_log); fflush(g_log);
	va_end(a);
}
template <class T> static T Rd(const void* p, size_t off = 0) { return p ? *(T*)((uint8_t*)p + off) : T{}; }

// ---------- request ----------
struct Set { int cls, item[6], deco[18]; }; // item: weapon, then head to legs
struct Request { long long until = 0; int quest = 0, monster = 0, from = 0; std::string boss, autotest; bool noAch = false; bool gear = false; Set set; };
static Request g_req;
static bool ReadRequest() {
	std::ifstream in(g_dir + "\\request.txt");
	if (!in) return false;
	for (std::string line; std::getline(in, line); ) {
		std::istringstream s(line); std::string k; s >> k;
		if (k == "until") s >> g_req.until;
		else if (k == "boss") { std::getline(s, g_req.boss); g_req.boss.erase(0, g_req.boss.find_first_not_of(' ')); }
		else if (k == "quest") s >> g_req.quest >> g_req.monster >> g_req.from;
		else if (k == "noachievements") g_req.noAch = true;
		else if (k == "autotest") s >> g_req.autotest;
		else if (k == "set") { g_req.gear = bool(s >> g_req.set.cls); for (int& a : g_req.set.item) g_req.gear = g_req.gear && s >> a; for (int& d : g_req.set.deco) g_req.gear = g_req.gear && s >> d; }
	}
	in.close();
	DeleteFileA((g_dir + "\\request.txt").c_str()); // consumed once
	return g_req.until >= (long long)time(nullptr);
}

// ---------- the save is never written ----------
// ISteamRemoteStorage: everything that writes, forgets or deletes answers "done" and does nothing. Reading stays real.
static bool __fastcall NoWrite(void*, const char* name, const void*, int n) { Log("save write ignored: %s, %d bytes", name, n); return true; }
static uint64_t __fastcall NoWriteAsync(void*, const char* name, const void*, uint32_t n) { Log("async save write refused: %s, %u bytes", name, n); return 0; }
static bool __fastcall NoDelete(void*, const char* name) { Log("save delete ignored: %s", name); return true; }
static uint64_t __fastcall NoStream(void*, const char* name) { Log("save stream refused: %s", name); return ~0ull; }
// The gear is made up, so it must never reach other players: Steam answers no to any online session.
static uint64_t __fastcall NoLobby(void*, uint64_t, uint64_t) { Log("online session refused"); return 0; }
static bool __fastcall NotOnline(void*) { return false; } // Steam in offline mode: the game then offers its own offline play
// The game has already started Steam when it loads this DLL, long before its title screen: the object it uses is changed in place.
static bool ProtectSave() {
	// The game also keeps a safety copy in <game>\\savedata_backup: sent to a folder of its own, the player's copy stays good.
	auto base = (uint8_t*)GetModuleHandleA(nullptr);
	auto rdata = IMAGE_FIRST_SECTION((IMAGE_NT_HEADERS*)(base + ((IMAGE_DOS_HEADER*)base)->e_lfanew)) + 1;
	static bool moved;
	for (uint8_t *a = base + rdata->VirtualAddress, *end = a + rdata->Misc.VirtualSize - 16; a < end && !moved; a++)
		if (*a == 's' && !memcmp(a, "savedata_backup", 16)) { DWORD old; moved = VirtualProtect(a, 16, PAGE_READWRITE, &old); if (moved) { memcpy(a, "BossFall_backup", 16); VirtualProtect(a, 16, old, &old); } }
	if (!moved) return false;
	auto steam = GetModuleHandleA("steam_api64.dll");
	auto user = (int(*)())GetProcAddress(steam, "SteamAPI_GetHSteamUser");
	auto find = (void***(*)(int, const char*))GetProcAddress(steam, "SteamInternal_FindOrCreateUserInterface");
	if (!user || !find || !user()) return false;
	void*** storage = find(user(), "STEAMREMOTESTORAGE_INTERFACE_VERSION016");
	void*** lobbies = find(user(), "SteamMatchMaking009");
	void*** me = find(user(), "SteamUser021");
	struct { void*** of; int i; void* fn; } blocked[] = { { storage, 0, NoWrite }, { storage, 2, NoWriteAsync }, { storage, 5, NoDelete }, { storage, 6, NoDelete }, { storage, 9, NoStream },
		{ lobbies, 4, NoLobby }, { lobbies, 13, NoLobby }, { lobbies, 14, NoLobby }, { me, 1, NotOnline } }; // list, create, join
	if (!storage || !lobbies || !me) return false;
	for (auto& b : blocked) {
		DWORD old;
		if (!VirtualProtect(&(*b.of)[b.i], 8, PAGE_EXECUTE_READWRITE, &old)) { Log("cannot protect the save: game closed"); TerminateProcess(GetCurrentProcess(), 1); }
		(*b.of)[b.i] = b.fn; VirtualProtect(&(*b.of)[b.i], 8, old, &old);
	}
	return true;
}

// ---------- the pad: the mod presses A for the player from the title screen to the monster ----------
// Pad 0 is the player's own when there is one, else an idle one that stays plugged (unplugging it would pause the game).
static volatile bool g_pressA; static volatile short g_stick; // A: next; right stick, left or right: turns the camera
static DWORD WINAPI FakePad(DWORD user, void* st) {
	static auto real = (DWORD(WINAPI*)(DWORD, void*))GetProcAddress(LoadLibraryA("xinput1_4.dll"), "XInputGetState");
	bool test = !g_req.autotest.empty(), own = !test && real && real(user, st) == ERROR_SUCCESS;
	if (own && user != 0) return ERROR_SUCCESS;
	if (user != 0) return ERROR_DEVICE_NOT_CONNECTED;
	static DWORD packet, last; static int held; if (!own) memset(st, 0, 16);
	if (test && GetTickCount() - last > 50) { last = GetTickCount(); held = 0; std::ifstream in(g_dir + "\\pad.txt"); in >> std::hex >> held; } // buttons held by the test
	*(WORD*)((uint8_t*)st + 4) |= (WORD)(held | (g_pressA && GetTickCount() % 550 < 150 ? 0x1000 : 0)); if (g_stick) ((short*)st)[6] = g_stick;
	*(DWORD*)st = ++packet;
	return ERROR_SUCCESS;
}
static DWORD WINAPI FakeCaps(DWORD user, DWORD flags, void* caps) { // without it the game never asks for the buttons
	static auto real = (DWORD(WINAPI*)(DWORD, DWORD, void*))GetProcAddress(LoadLibraryA("xinput1_4.dll"), "XInputGetCapabilities");
	if (g_req.autotest.empty() && real && real(user, flags, caps) == ERROR_SUCCESS) return ERROR_SUCCESS;
	if (user != 0) return ERROR_DEVICE_NOT_CONNECTED;
	memset(caps, 0, 20); ((uint8_t*)caps)[0] = ((uint8_t*)caps)[1] = 1; *(WORD*)((uint8_t*)caps + 4) = 0xF3FF;
	return ERROR_SUCCESS;
}
// ---------- self-test: no sound, always active; the test runs the game on a hidden desktop ----------
static HWND WINAPI FakeActive() {
	static HWND own;
	if (!own) own = FindWindowA("MT FRAMEWORK", nullptr);
	return own;
}
// The game's audio session is muted before it can open a sound device (its first request waits for that).
static HANDLE g_muted; static DWORD g_muter;
static bool Mute() {
	g_muter = GetCurrentThreadId();
	CoInitializeEx(nullptr, COINIT_MULTITHREADED);
	IMMDeviceEnumerator* all = nullptr; IMMDevice* out = nullptr; IAudioSessionManager* sessions = nullptr; ISimpleAudioVolume* volume = nullptr;
	MULTI_QI q = { &__uuidof(IMMDeviceEnumerator), nullptr, S_OK };
	if (FAILED(CoCreateInstanceEx(__uuidof(MMDeviceEnumerator), nullptr, CLSCTX_ALL, nullptr, 1, &q))) return false;
	all = (IMMDeviceEnumerator*)q.pItf; BOOL is = FALSE;
	return SUCCEEDED(all->GetDefaultAudioEndpoint(eRender, eConsole, &out)) && SUCCEEDED(out->Activate(__uuidof(IAudioSessionManager), CLSCTX_ALL, nullptr, (void**)&sessions))
		&& SUCCEEDED(sessions->GetSimpleAudioVolume(nullptr, FALSE, &volume)) && SUCCEEDED(volume->SetMute(TRUE, nullptr)) && SUCCEEDED(volume->GetMute(&is)) && is;
}
static HRESULT WINAPI MutedCreate(REFCLSID c, LPUNKNOWN outer, DWORD ctx, REFIID iid, LPVOID* out) {
	*out = nullptr;
	if (c == __uuidof(MMDeviceEnumerator) && GetCurrentThreadId() != g_muter) WaitForSingleObject(g_muted, INFINITE);
	MULTI_QI q = { &iid, nullptr, S_OK };
	HRESULT r = CoCreateInstanceEx(c, outer, ctx, nullptr, 1, &q);
	*out = q.pItf; return FAILED(r) ? r : q.hr;
}
// Replaces a Windows function for this process only (the original is lost).
static bool Replace(const char* dll, const char* name, void* to) {
	auto fn = (uint8_t*)GetProcAddress(LoadLibraryA(dll), name); DWORD old;
	if (!fn || !VirtualProtect(fn, 12, PAGE_EXECUTE_READWRITE, &old)) { Log("cannot replace %s", name); return false; }
	uint8_t jump[12] = { 0x48, 0xB8, 0, 0, 0, 0, 0, 0, 0, 0, 0xFF, 0xE0 }; memcpy(jump + 2, &to, 8); // mov rax, to; jmp rax
	memcpy(fn, jump, 12); VirtualProtect(fn, 12, old, &old);
	return true;
}

// The test never holds or moves the player's mouse.
static BOOL WINAPI NoClip(const RECT*) { return TRUE; }
static BOOL WINAPI NoMove(int, int) { return TRUE; }

// Pictures for the test (a hidden desktop cannot be captured): when shot.txt appears, the next frame goes to shot.bmp.
typedef HRESULT(WINAPI* PresentFn)(IDXGISwapChain*, UINT, UINT);
static PresentFn g_present; static volatile long g_frames;
static HRESULT WINAPI ShotPresent(IDXGISwapChain* sc, UINT sync, UINT flags) {
	g_frames++;
	static DWORD last;
	if (GetTickCount() - last > 200) {
		last = GetTickCount();
		if (DeleteFileA((g_dir + "\\shot.txt").c_str())) {
			ID3D11Texture2D *back = nullptr, *copy = nullptr; ID3D11Device* dev = nullptr; ID3D11DeviceContext* ctx = nullptr;
			if (SUCCEEDED(sc->GetBuffer(0, __uuidof(ID3D11Texture2D), (void**)&back)) && SUCCEEDED(sc->GetDevice(__uuidof(ID3D11Device), (void**)&dev))) {
				D3D11_TEXTURE2D_DESC d; back->GetDesc(&d); D3D11_TEXTURE2D_DESC c = d;
				c.Usage = D3D11_USAGE_STAGING; c.BindFlags = 0; c.CPUAccessFlags = D3D11_CPU_ACCESS_READ; c.MiscFlags = 0;
				dev->GetImmediateContext(&ctx); D3D11_MAPPED_SUBRESOURCE m;
				if (SUCCEEDED(dev->CreateTexture2D(&c, nullptr, &copy))) {
					ctx->CopyResource(copy, back);
					if (SUCCEEDED(ctx->Map(copy, 0, D3D11_MAP_READ, 0, &m))) {
						if (FILE* f = fopen((g_dir + "\\shot.raw").c_str(), "wb")) { int h[3] = { (int)d.Width, (int)d.Height, (int)d.Format }; fwrite(h, 4, 3, f); for (UINT y = 0; y < d.Height; y++) fwrite((uint8_t*)m.pData + y * m.RowPitch, 4, d.Width, f); fclose(f); }
						ctx->Unmap(copy, 0);
					}
					copy->Release();
				}
				ctx->Release();
			}
			if (back) back->Release(); if (dev) dev->Release();
			std::ofstream(g_dir + "\\shot.ok") << g_frames;
		}
	}
	return g_present(sc, sync, flags);
}
static void HookPresent() { // the function table is shared by every swap chain: taken from a small one of ours
	HWND w = CreateWindowA("STATIC", "", WS_POPUP, 0, 0, 8, 8, nullptr, nullptr, nullptr, nullptr);
	DXGI_SWAP_CHAIN_DESC d = {}; d.BufferCount = 1; d.BufferDesc.Format = DXGI_FORMAT_R8G8B8A8_UNORM; d.BufferUsage = DXGI_USAGE_RENDER_TARGET_OUTPUT; d.OutputWindow = w; d.SampleDesc.Count = 1; d.Windowed = TRUE;
	IDXGISwapChain* sc = nullptr; ID3D11Device* dev = nullptr; DWORD old;
	HRESULT r = D3D11CreateDeviceAndSwapChain(nullptr, D3D_DRIVER_TYPE_HARDWARE, nullptr, 0, nullptr, 0, D3D11_SDK_VERSION, &d, &sc, &dev, nullptr, nullptr);
	Log("picture hook: %lx", r);
	if (FAILED(r)) return;
	void** table = *(void***)sc; g_present = (PresentFn)table[8];
	VirtualProtect(&table[8], 8, PAGE_EXECUTE_READWRITE, &old); table[8] = (void*)ShotPresent; VirtualProtect(&table[8], 8, old, &old);
	sc->Release(); dev->Release(); DestroyWindow(w);
}

// ---------- the game's own thread ----------
// The one place of the game's code with these bytes (null if none or several).
static uint8_t* Scan(const char* pat) {
	std::vector<int> p; std::istringstream in(pat);
	for (std::string t; in >> t; ) p.push_back(t[0] == '?' ? -1 : (int)strtol(t.c_str(), nullptr, 16));
	auto base = (uint8_t*)GetModuleHandleA(nullptr); auto text = IMAGE_FIRST_SECTION((IMAGE_NT_HEADERS*)(base + ((IMAGE_DOS_HEADER*)base)->e_lfanew));
	uint8_t *lo = base + text->VirtualAddress, *hi = lo + text->Misc.VirtualSize - p.size(), *hit = nullptr;
	for (uint8_t* a = lo; (a = (uint8_t*)memchr(a, p[0], hi - a)); a++) {
		size_t i = 1; while (i < p.size() && (p[i] < 0 || a[i] == p[i])) i++;
		if (i == p.size()) { if (hit) return nullptr; hit = a; }
	}
	return hit;
}
static void Frame();
// The game's main update calls Frame() first: "mov rcx, [rbx+0AF888h]; mov rax, [rcx]; call [rax+48h]" becomes a call to a copy that does both.
static volatile bool g_ready; // the save is protected: the quest may start
static bool HookFrame() {
	auto at = Scan("48 8B 8B 88 F8 0A 00 48 8B 01 FF 50 48"); DWORD old;
	auto stub = (uint8_t*)VirtualAlloc(nullptr, 64, MEM_COMMIT | MEM_RESERVE, PAGE_EXECUTE_READWRITE);
	if (!at || !stub || !VirtualProtect(at, 13, PAGE_EXECUTE_READWRITE, &old)) return false;
	uint8_t code[] = { 0x48, 0x83, 0xEC, 0x28, 0x48, 0xB8, 0, 0, 0, 0, 0, 0, 0, 0, 0xFF, 0xD0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0x48, 0x83, 0xC4, 0x28, 0xC3 }; // sub rsp; call Frame; the 3 instructions; add rsp; ret
	void* fn = (void*)Frame; memcpy(code + 6, &fn, 8); memcpy(code + 16, at, 13); memcpy(stub, code, sizeof code);
	uint8_t call[13] = { 0x48, 0xB8, 0, 0, 0, 0, 0, 0, 0, 0, 0xFF, 0xD0, 0x90 }; memcpy(call + 2, &stub, 8); memcpy(at, call, 13);
	VirtualProtect(at, 13, old, &old);
	return true;
}

// ---------- game ----------
static uint8_t* const pUserData = (uint8_t*)0x145013950; // sUserData*: current slot at 0xA0, slots at 0xA8
static uint8_t* const pArea = (uint8_t*)0x1451C42B8;     // sMhArea*: stage at 0xD328
static uint8_t* Hunter() { auto s = Rd<uint8_t*>(pUserData); int n = Rd<int>(s, 0xA0); auto a = Rd<uint8_t*>(s, 0xA8); return a && n >= 0 && n < 3 ? a + n * 0x26CC00ll : nullptr; }
// The hunter's data, as in the save. Equipment: 0x98 bytes each; loadouts: 0x2B0 bytes each.
static uint8_t* Equip(uint8_t* h, int i) { return h + 0x41068 + i * 0x98; }
static uint8_t* Loadout(uint8_t* h, int i) { return h + 0x10CBE8 + i * 0x2B0; }
static int& Int(uint8_t* p, int ofs) { return *(int*)(p + ofs); }
static bool Wears(uint8_t* h) {
	for (int k = 0; k < 6; k++) { int i = Int(h, 0xA8 + 4 * k); if (i < 0 || i >= 2500 || Int(Equip(h, i), 0x18) != !k || Int(Equip(h, i), 0x20) != (k ? k - 1 : g_req.set.cls) || Int(Equip(h, i), 0x24) != g_req.set.item[k]) return false; }
	return true;
}
static bool Created(uint8_t* h) { return h[0x38] == 1; } // 0: an empty place, already filled with a "PLAYER 1"
// Hunter rank 1: maybe still in the opening scenes or the tutorial, where the hunter has no weapon and no quest starts.
static bool Beginner(uint8_t* h) { return Created(h) && Int(h, 0x90) < 2; }
// No hunter, or a beginner: one is lent by BOSSFALL (hunter.bin, made by tools/starter-make.js), never saved.
static bool LendHunter(uint8_t* h) {
	std::ifstream in(g_dir + "\\hunter.bin", std::ios::binary);
	std::vector<uint64_t> b(0x26CC00 / 8);
	if (!in.read((char*)b.data(), 0x26CC00)) return false;
	auto to = (uint64_t*)h;
	for (size_t i = 0; i < b.size(); i++) if (to[i] >> 28 != 0x14) to[i] = b[i]; // the game's own pointers stay
	return Created(h);
}
static bool GiveGear(uint8_t* h) {
	int weapon = Int(h, 0xA8);
	if (weapon < 0 || weapon >= 2500 || Int(Equip(h, weapon), 0x18) != 1) return false; // no hunter there
	int at[8], n = 0, insect = -1; // free places of the box (type -1), the player's own kinsect (type 4)
	for (int i = 1; i < 2500; i++) {
		if (Int(Equip(h, i), 0x8) != i) continue;
		if (n < 8 && Int(Equip(h, i), 0x18) == -1) at[n++] = i;
		if (insect < 0 && Int(Equip(h, i), 0x18) == 4) insect = i;
	}
	if (n < 8) return false;
	if (g_req.set.cls == 10 && insect < 0) { insect = at[6]; auto e = Equip(h, insect); Int(e, 0x18) = 4; Int(e, 0x20) = 0; Int(e, 0x24) = 192; } // none yet: the first one of the game
	for (int k = 0; k < 6; k++) {
		auto e = Equip(h, at[k]);
		Int(e, 0x18) = !k; Int(e, 0x20) = k ? k - 1 : g_req.set.cls; Int(e, 0x24) = g_req.set.item[k]; Int(e, 0x28) = 0; // weapon or armor, class or part, id, level
		if (!k && g_req.set.cls == 10) Int(e, 0x3C) = insect;
		for (int j = 0; j < 3; j++) Int(e, 0x30 + 4 * j) = g_req.set.deco[3 * k + j];
		Int(h, 0xA8 + 4 * k) = at[k]; // worn
	}
	auto charm = Equip(h, at[7]); // Health Charm III: always 150 health
	Int(charm, 0x18) = 2; Int(charm, 0x20) = 5; Int(charm, 0x24) = 36; Int(charm, 0x28) = 2;
	Int(h, 0xC0) = at[7];
	Int(h, 0xC4) = 1; Int(h, 0xC8) = 3; // the two best mantles: Temporal, Rocksteady
	int free = 0; while (free < 223 && Int(Loadout(h, free), 0x10C) >= 0) free++; // all taken: the last one, this session only
	auto l = Loadout(h, free);
	memset(l + 0xC, 0, 0x100); strcpy((char*)l + 0xC, "BOSSFALL");
	for (int i = 0; i < 9; i++) Int(l, 0x10C + 4 * i) = Int(h, 0xA8 + 4 * i); // weapon, armor, charm, tools as worn
	for (int i = 0; i < 27; i++) { int item = Int(h, 0xA8 + 4 * (i / 3)); Int(l, 0x130 + 4 * i) = item > 0 && i < 21 ? Int(Equip(h, item), 0x30 + 4 * (i % 3)) : -1; }
	return true;
}
// A full pouch (24 places of 16 bytes: item at +8, count at +12) and, for bows and bowguns, a full ammo pouch (18 places).
static void FillPouch(uint8_t* h) {
	static const int items[24][2] = { { 1, 10 }, { 2, 10 }, { 3, 2 }, { 4, 1 }, { 7, 10 }, { 9, 10 }, { 19, 2 }, { 13, 5 }, { 1000, 5 }, // potion, mega, max, ancient, nulberry, ration, mega dash juice, cool and hot drink
		{ 20, 3 }, { 22, 3 }, { 26, 3 }, { 28, 3 }, { 1008, 2 }, // might seed, mega demondrug, mega armorskin, lifepowder, dust of life
		{ 80, 1 }, { 81, 1 }, { 59, 8 }, { 60, 3 }, { 75, 3 }, { 76, 2 }, // pitfall trap, shock trap, tranq bomb, flash pod, large and mega barrel bomb
		{ 90, 1 }, { 91, 1 }, { 92, 1 }, { 93, 1 } }; // power charm and talon, armor charm and talon
	static const int coatings[18][2] = { { 175, 50 }, { 176, 20 }, { 177, 20 }, { 178, 20 }, { 180, 20 } };
	static const int ammo[18][2] = { { 138, 50 }, { 139, 50 }, { 140, 40 }, { 141, 30 }, { 142, 20 }, { 143, 50 }, { 144, 30 }, { 145, 15 }, { 146, 5 }, { 147, 5 }, { 148, 5 }, { 152, 50 }, { 153, 50 }, { 154, 50 }, { 155, 50 }, { 156, 10 }, { 168, 20 } };
	auto put = [&](int ofs, const int(*from)[2], int n) { for (int i = 0; i < n; i++) { Int(h, ofs + 16 * i + 8) = from[i][0]; Int(h, ofs + 16 * i + 12) = from[i][1]; } };
	put(0x38080, items, 24);
	if (g_req.set.cls >= 11) put(0x38200, g_req.set.cls == 11 ? coatings : ammo, 18);
}
static int Stage() { auto a = Rd<uint8_t*>(pArea); return a ? Rd<int>(a, 0xD328) : 0; }

// ---------- the quest ----------
static uint8_t* const pQuest = (uint8_t*)0x14500ED30;  // sQuest*: quest at 0x4C, 0x54 = 2 in the quest, 3 completed, 5 failed
static uint8_t* const pPlayer = (uint8_t*)0x14500ECA0; // sPlayer*: own player at 0xAE40, then 24 of 0x740 bytes from 0x48
static uint8_t* const pCamera = (uint8_t*)0x1451C4400; // sMhCamera*: camera of the first view at 0x58, its place at 0x150, what it looks at at 0x170
static uint8_t* const pUnit = (uint8_t*)0x1451238C8;   // sMhUnit*: first monster at 0x840, each one gives the next at 0x30
struct Vec { float x, y, z; };
static Vec& Pos(uint8_t* unit) { return *(Vec*)(unit + 0x160); }
static uint8_t* Player() {
	auto s = Rd<uint8_t*>(pPlayer); auto own = Rd<uint8_t*>(s, 0xAE40);
	for (int i = 0; s && i < 24; i++) if (auto e = s + 0x48 + i * 0x740; Rd<uint8_t*>(e) == own) return Rd<uint8_t*>(e, 0x10);
	return nullptr;
}
static uint8_t* Monster() {
	auto u = Rd<uint8_t*>(Rd<uint8_t*>(pUnit), 0x840);
	for (int i = 0; u && i < 200; i++, u = Rd<uint8_t*>(u, 0x30)) {
		auto name = [&] { auto f = Rd<uint8_t*>(Rd<uint8_t*>(u), 0x20); auto dti = f + 7 + *(int*)(f + 3); return Rd<const char*>(dti, 8); }(); // each class gives its name: uEm007...
		if (strncmp(name, "uEm", 3) || !isdigit((unsigned char)name[3]) || Rd<int>(u, 0x12280) != g_req.monster) continue;
		if (auto hp = Rd<uint8_t*>(u, 0x7670); hp && Rd<float>(hp, 0x64) > 0) return u;
	}
	return nullptr;
}
// The hunter has eaten: the game's own function, as after a meal at the canteen.
static void Eat() {
	auto s = Rd<uint8_t*>(pPlayer);
	static auto apply = (void(*)(uint8_t*, uint64_t, void*))Scan("48 89 5C 24 08 48 89 6C 24 10 48 89 74 24 18 48 89 7C 24 20 41 55 41 56 41 57 48 83 EC 50 33 DB 48 8D 71 50 8B FB 4C 8B DE 4D 8B F8 4C 8B F2 4C 8B E9");
	if (!apply) return Log("no meal");
	alignas(8) uint8_t meal[0x28]; memcpy(meal, s + 0x3E0, 0x28);
	const int levels[8] = { 5, 2, 3, 3, 3, 32, 28, 9 }; // health +50, stamina +50, attack, defense and resistances +15; Felyne Moxie, Foodie, Defender (Hi)
	memcpy(meal + 8, levels, sizeof levels);
	apply(s, Rd<uint64_t>(s, 0xAE40), meal);
	Log("meal eaten");
}
static uint8_t* QuestData(uint8_t* q, int id) {
	auto list = (uint8_t**)(q + 0xAEA8); auto n = Rd<uint64_t>(q, 0xCEA8);
	for (uint64_t i = 0; i < n && i < 1024; i++) if (Int(list[i], 0xB0 + 0x30) == id) return list[i] + 0xB0;
	return nullptr;
}
// An arena quest takes the monster, rank and difficulty of the monster's own quest; the place stays the arena.
static bool Borrow(uint8_t* q) {
	auto to = QuestData(q, g_req.quest), from = QuestData(q, g_req.from);
	if (!to || !from || Int(from, 0x60) << 16 >> 16 != g_req.monster) return false;
	memcpy(to + 0x34, from + 0x34, 0x10); memcpy(to + 0x48, from + 0x48, 0x28); // stars and rank; level and objective (the stage is in between)
	if (g_req.quest == 991) Int(to, 0x44) = Int(from, 0x44); // Safi'jiiva: only in its own lair, which its siege quest never starts
	for (int ofs : { 0xA0, 0xF4, 0x110 }) Int(to, ofs) = Int(from, ofs); // first monster: which, health and strength levels
	return true;
}
static volatile float g_hp, g_max; // the monster's health, read in the game's thread, written for the app's health bar by Main
static void Result(const char* how) {
	if (!strcmp(how, "done")) g_hp = 0;
	std::ofstream(g_dir + "\\result.json") << "{\"" << how << "\":\"" << g_req.boss << "\"}";
	Log("result: %s", how);
}
// The edge never wears off: put back to the best it has been with this weapon.
static void KeepSharp() {
	auto w = Rd<uint8_t*>((uint8_t*)0x1450139A0); // where HunterPie reads it
	for (int ofs : { 0x50, 0x98, 0x10, 0x70, 0x18, 0x550 }) w = Rd<uint8_t*>(w, ofs);
	if (!w) return;
	static int weapon, best, level; int now = Rd<int>(w, 0x20F8), color = Rd<int>(w, 0x20FC), id = Rd<int>(w, 0x1D0C);
	if (g_req.set.cls > 10 || now < 0 || now > 1000 || color < 0 || color > 6) return; // bows and bowguns have no edge
	if (id != weapon || now > best) { weapon = id; best = now; level = color; Log("edge %d, color %d", now, color); }
	else if (now < best) { Int(w, 0x20F8) = best; Int(w, 0x20FC) = level; }
}
// A fight is for a race between friends: the monster has half its health.
static const float HEALTH = .5f;
static void Shorten(uint8_t* m) {
	static uint8_t* done; if (m == done) return;
	done = m; auto hp = Rd<uint8_t*>(m, 0x7670);
	if (auto h = Hunter()) Log("mantles %d %d", Int(h, 0xC4), Int(h, 0xC8));
	Log("monster health %.0f, now x%.2f", Rd<float>(hp, 0x60), HEALTH);
	*(float*)(hp + 0x60) *= HEALTH; *(float*)(hp + 0x64) *= HEALTH;
}
// Runs in the game's own thread, before each of its updates.
static void Frame() {
	static DWORD landed; static int tries;
	static enum { Village, Travel, Move, Fight, Over } at;
	static DWORD since; // start of the current wait
	DWORD now = GetTickCount();
	if (static DWORD last; !g_req.autotest.empty() && now - last > 200) {
		last = now;
		uint64_t v[5] = {}; std::ifstream in(g_dir + "\\call.txt"); // the test calls a function of the game: address, then up to 4 values (hexadecimal)
		if (in) { for (auto& x : v) in >> std::hex >> x; in.close(); DeleteFileA((g_dir + "\\call.txt").c_str()); }
		if (v[0]) Log("call %llx = %llx", v[0], ((uint64_t(*)(uint64_t, uint64_t, uint64_t, uint64_t))v[0])(v[1], v[2], v[3], v[4]));
	}
	auto q = Rd<uint8_t*>(pQuest);
	if (!g_ready || !q) return;
	int stage = Stage();

	if (at == Village) {
		static bool filled;
		if (stage <= 0 || !Hunter() || !Player()) { since = now; return; }
		if (!filled) { FillPouch(Hunter()); Eat(); filled = true; Log("pouch filled"); }
		if (!g_req.quest || now - since < 1500) return;
		static auto accept = (void(*)(uint8_t*, int, bool))Scan("40 53 57 41 57 48 83 EC 50 48 8B D9 45 0F B6 F8");
		static auto depart = (uint64_t(*)(uint8_t*, bool))Scan("48 8B C4 53 55 48 81 EC 08 02 00 00");
		if (accept && depart && (!g_req.from || Borrow(q))) accept(q, g_req.quest, false);
		if (!accept || !depart || Int(q, 0x4C) != g_req.quest) { Log("quest %d cannot start", g_req.quest); g_pressA = false; at = Over; return; }
		depart(q, false);
		Log("left on quest %d", g_req.quest);
		at = Travel; since = now;
	} else if (at == Travel) {
		if (Int(q, 0x54) != 2 || !Player() || !Monster()) { since = now; return; }
		// The hunter comes in hanging from a wingdrake, which decides where it is until the landing.
		static Vec was; auto p = Player(), m = Monster();
		if (fabsf(Pos(p).x - was.x) + fabsf(Pos(p).y - was.y) + fabsf(Pos(p).z - was.z) > 3) { was = Pos(p); if (now - since < 25000) landed = now; }
		if (now - since < 2500 || now - landed < 1000) return;
		g_pressA = false;
		Vec d = { Pos(m).x - Pos(p).x, Pos(m).y + 80 - Pos(p).y, Pos(m).z - Pos(p).z };
		for (int ofs : { 0x160, 0xA50 }) { auto& v = *(Vec*)(p + ofs); v.x += d.x; v.y += d.y; v.z += d.z; } // position and its collision: no wall in the way
		at = Move; since = now;
	} else if (at == Move) {
		// From the monster's own place (always solid ground), pushed out in front of it: walls stop this move.
		auto p = Player(), m = Monster();
		if (!p || !m) { at = Travel; return; }
		float* r = (float*)(m + 0x170); // rotation (x, y, z, w)
		float fx = 2 * (r[0] * r[2] + r[3] * r[1]), fz = 1 - 2 * (r[0] * r[0] + r[1] * r[1]), len = sqrtf(fx * fx + fz * fz);
		if (len < .01f) { fx = 0; fz = len = 1; }
		fx /= len; fz /= len;
		float x = Pos(p).x - Pos(m).x, z = Pos(p).z - Pos(m).z;
		if (x * x + z * z < 1100 * 1100 && now - since < 700) { Pos(p).x += fx * 60; Pos(p).z += fz * 60; }
		float yaw = atan2f(-fx, -fz) / 2, face[4] = { 0, sinf(yaw), 0, cosf(yaw) }; memcpy(p + 0x170, face, 16);
		if (now - since < 700) return;
		if (x * x + z * z > 1800 * 1800 && ++tries < 4) { at = Travel; since = landed = now - 2500; return; } // it moved away meanwhile
		// The camera is turned like a player would, until the monster is in the middle.
		static DWORD turn; static float worst; static short side = 30000; if (!turn) turn = now;
		auto cam = Rd<uint8_t*>(Rd<uint8_t*>(pCamera), 0x58); float off = 0;
		if (cam) {
			Vec at = *(Vec*)(cam + 0x150), to = *(Vec*)(cam + 0x170); float ax = to.x - at.x, az = to.z - at.z, bx = Pos(m).x - at.x, bz = Pos(m).z - at.z;
			off = fabsf(atan2f(ax * bz - az * bx, ax * bx + az * bz)) * 57.3f;
		}
		if (off > 12 && now - turn < 4000) {
			if (!g_stick) worst = off; else if (off > worst + 5) { side = -side; worst = off; } // the wrong way (or an inverted camera)
			else if (off < worst) worst = off;
			g_stick = side; return;
		}
		g_stick = 0; Log("camera %.0f degrees off after %u ms", off, now - turn);
		Log("in front of monster %d: %.0f away, health %.0f, stage %d, quests at %p", g_req.monster, sqrtf(x * x + z * z), Rd<float>(Rd<uint8_t*>(p, 0x7630), 0x60), stage, q);
		at = Fight;
	} else if (at == Fight) {
		KeepSharp();
		if (auto m = Monster()) { Shorten(m); auto hp = Rd<uint8_t*>(m, 0x7670); g_max = Rd<float>(hp, 0x60); g_hp = Rd<float>(hp, 0x64); }
		// One faint and it is lost, not three: the fights are short enough.
		static DWORD down; auto me = Rd<uint8_t*>(Player(), 0x7630);
		if (!me || Rd<float>(me, 0x64) > 0) down = 0; else if (!down) down = now;
		if (static bool hit; me && g_req.autotest == "faint" && !hit && g_hp > 0) { hit = true; Log("health %.0f, set to 0", Rd<float>(me, 0x64)); *(float*)(me + 0x64) = 0; }
		if (down && now - down > 500) { Result("lost"); at = Over; return; }
		int state = Int(q, 0x38) == 3 ? q[0x29460] : Int(q, 0x54); // the first one when the game counts itself in a session
		if (state != 3 && state != 5) return;
		Result(state == 3 ? "done" : "lost");
		at = Over;
	}
}

static DWORD WINAPI Main(void*) {
	bool safe = false, blocked = false;
	for (int i = 0; i < 3000 && !(safe = ProtectSave()); i++) Sleep(10);
	Log(safe ? "the save is read only from here, and the game offline" : "the save cannot be protected: nothing is changed");
	if (!safe) { if (!g_req.autotest.empty()) TerminateProcess(GetCurrentProcess(), 1); return 0; }
	if (!g_req.autotest.empty()) { if (!Mute()) { Log("cannot mute: closed"); TerminateProcess(GetCurrentProcess(), 1); } Log("muted"); SetEvent(g_muted); HookPresent(); PostMessageA(FakeActive(), WM_ACTIVATEAPP, 1, 0); PostMessageA(FakeActive(), WM_ACTIVATE, 1, 0); PostMessageA(FakeActive(), WM_SETFOCUS, 0, 0); }
	g_ready = true;
	SetThreadDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2); // the window's place in real pixels
	for (int last = -1; ; Sleep(100)) {
		// hp.txt, for the health bar the app draws over the game (src/hpbar.js reads it): written only when something changed.
		if (HWND w = g_max > 0 ? FindWindowA("MT FRAMEWORK", nullptr) : nullptr) {
			static std::string was; RECT r{}; POINT o{}; GetClientRect(w, &r); ClientToScreen(w, &o);
			char line[160]; snprintf(line, sizeof line, "%d %d %d %d %d %d %d %lu .", (int)ceilf(g_hp), (int)ceilf(g_max), o.x, o.y, r.right, r.bottom, GetForegroundWindow() == w, GetCurrentProcessId());
			if (was != line) { was = line; std::ofstream(g_dir + "\\hp.txt") << line; }
		}
		// The save is read at the start and again when the player picks "Start": the gear is put back until the hunter is in
		// the village (from there the player may change it). A hunter's data is complete when its equipment box is numbered.
		if (auto a = Rd<uint8_t*>(Rd<uint8_t*>(pUserData), 0xA8); g_req.gear && a && Stage() <= 0)
			for (int i = 0; i < 3; i++) {
				auto h = a + i * 0x26CC00ll;
				if (Int(Equip(h, 2499), 0x8) != 2499) continue;
				if (memcmp(h + 0x50, "BOSSFALL", 8)) { // self-tests: the player's hunters do not count, or have just been created
					if (g_req.autotest == "nohunter") h[0x38] = 0;
					if (g_req.autotest == "beginner" && Created(h)) Int(h, 0x90) = 1;
				}
				bool none = i == 0 && !Created(h) && !Created(h + 0x26CC00ll) && !Created(h + 2 * 0x26CC00ll);
				if ((none || Beginner(h)) && LendHunter(h)) Log("hunter %d: %s, one is lent", i + 1, none ? "none" : "a beginner");
				if (Created(h) && !Wears(h) && GiveGear(h)) { Log("hunter %d: gear worn", i + 1); g_pressA = g_req.quest != 0; } // never pressed without a hunter: it would create one
			}
		if (g_req.noAch && !blocked && (blocked = NoAchievements())) Log("achievements blocked");
		if (Stage() != last) { last = Stage(); Log("stage %d, gear worn: %d", last, last > 0 && Hunter() && Wears(Hunter())); }
	}
}

BOOL WINAPI DllMain(HINSTANCE h, DWORD reason, void*) {
	if (reason != DLL_PROCESS_ATTACH) return TRUE;
	char path[MAX_PATH]; GetModuleFileNameA(h, path, MAX_PATH);
	g_dir = path; g_dir.resize(g_dir.find_last_of("\\/")); g_dir += "\\BossFall";
	if (!ReadRequest()) return TRUE; // normal launch: plain dinput8, nothing else
	g_log = _fsopen((g_dir + "\\bossfall.log").c_str(), "w", _SH_DENYNO);
	Log("request %s, gear: %d", g_req.boss.c_str(), g_req.gear);
	g_muted = CreateEventA(nullptr, TRUE, FALSE, nullptr);
	bool pad = (g_req.quest || !g_req.autotest.empty()) && Replace("xinput9_1_0.dll", "XInputGetState", FakePad) && Replace("xinput9_1_0.dll", "XInputGetCapabilities", FakeCaps);
	if (!g_req.autotest.empty() && !(pad && Replace("combase.dll", "CoCreateInstance", MutedCreate) && Replace("user32.dll", "GetForegroundWindow", FakeActive) && Replace("user32.dll", "ClipCursor", NoClip) && Replace("user32.dll", "SetCursorPos", NoMove))) { Log("self-test refused"); TerminateProcess(GetCurrentProcess(), 1); }
	Log("frame hook: %d", HookFrame());
	CreateThread(nullptr, 0, Main, nullptr, 0, nullptr);
	return TRUE;
}
