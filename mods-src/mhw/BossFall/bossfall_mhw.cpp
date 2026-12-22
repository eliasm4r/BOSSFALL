// BOSSFALL for Monster Hunter: World (Iceborne, 15.23), installed as dinput8.dll next to MonsterHunterWorld.exe.
// It forwards DirectInput8Create to the system dinput8.dll and does NOTHING else unless the app left a
// valid request.txt in <game>\BossFall:
//   until <unix seconds> / boss <name> / set <weapon class> <weapon id> <head> <chest> <arms> <waist> <legs> <18 decoration ids, 3 for the weapon and each piece, -1 = none> /
//   noachievements / autotest look
// With a request: the game reads the player's save but NOTHING is written to it for the whole session (Steam's storage
// functions are replaced) and no online session can be joined; and as soon as the save is read, before a hunter is
// chosen, every hunter of the save wears the drawn weapon and armor (added to the equipment box, and kept as the loadout "BOSSFALL").
// Game facts (addresses, offsets) as documented by SharpPluginLoader (MIT).
#include <windows.h>
#include <mmdeviceapi.h>
#include <audiopolicy.h>
#include <d3d11.h>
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
struct Request { long long until = 0; std::string boss, autotest; bool noAch = false; bool gear = false; Set set; };
static Request g_req;
static bool ReadRequest() {
	std::ifstream in(g_dir + "\\request.txt");
	if (!in) return false;
	for (std::string line; std::getline(in, line); ) {
		std::istringstream s(line); std::string k; s >> k;
		if (k == "until") s >> g_req.until;
		else if (k == "boss") { std::getline(s, g_req.boss); g_req.boss.erase(0, g_req.boss.find_first_not_of(' ')); }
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

// ---------- self-test: a fake pad, no sound; the test runs the game on a hidden desktop ----------
static bool g_padAsked;
static DWORD WINAPI FakePad(DWORD user, void* st) {
	if (user != 0) return ERROR_DEVICE_NOT_CONNECTED;
	if (!g_padAsked) { g_padAsked = true; Log("pad read"); }
	static DWORD packet, last; static int held; memset(st, 0, 16); *(DWORD*)st = ++packet;
	if (GetTickCount() - last > 50) { last = GetTickCount(); held = 0; std::ifstream in(g_dir + "\\pad.txt"); in >> std::hex >> held; } // buttons held by the test
	*(WORD*)((uint8_t*)st + 4) = (WORD)held;
	return ERROR_SUCCESS;
}
static DWORD WINAPI FakeCaps(DWORD user, DWORD, void* caps) { // without it the game never asks for the buttons
	if (user != 0) return ERROR_DEVICE_NOT_CONNECTED;
	memset(caps, 0, 20); ((uint8_t*)caps)[0] = ((uint8_t*)caps)[1] = 1; *(WORD*)((uint8_t*)caps + 4) = 0xF3FF;
	return ERROR_SUCCESS;
}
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
static bool GiveGear(uint8_t* h) {
	int weapon = Int(h, 0xA8);
	if (weapon < 0 || weapon >= 2500 || Int(Equip(h, weapon), 0x18) != 1) return false; // no hunter there
	int at[7], n = 0, insect = -1; // free places of the box (type -1), the player's own kinsect (type 4)
	for (int i = 1; i < 2500; i++) {
		if (Int(Equip(h, i), 0x8) != i) continue;
		if (n < 7 && Int(Equip(h, i), 0x18) == -1) at[n++] = i;
		if (insect < 0 && Int(Equip(h, i), 0x18) == 4) insect = i;
	}
	if (n < 7) return false;
	if (g_req.set.cls == 10 && insect < 0) { insect = at[6]; auto e = Equip(h, insect); Int(e, 0x18) = 4; Int(e, 0x20) = 0; Int(e, 0x24) = 192; } // none yet: the first one of the game
	for (int k = 0; k < 6; k++) {
		auto e = Equip(h, at[k]);
		Int(e, 0x18) = !k; Int(e, 0x20) = k ? k - 1 : g_req.set.cls; Int(e, 0x24) = g_req.set.item[k]; Int(e, 0x28) = 0; // weapon or armor, class or part, id, level
		if (!k && g_req.set.cls == 10) Int(e, 0x3C) = insect;
		for (int j = 0; j < 3; j++) Int(e, 0x30 + 4 * j) = g_req.set.deco[3 * k + j];
		Int(h, 0xA8 + 4 * k) = at[k]; // worn
	}
	int free = 0; while (free < 223 && Int(Loadout(h, free), 0x10C) >= 0) free++; // all taken: the last one, this session only
	auto l = Loadout(h, free);
	memset(l + 0xC, 0, 0x100); strcpy((char*)l + 0xC, "BOSSFALL");
	for (int i = 0; i < 9; i++) Int(l, 0x10C + 4 * i) = Int(h, 0xA8 + 4 * i); // weapon, armor, charm, tools as worn
	for (int i = 0; i < 27; i++) { int item = Int(h, 0xA8 + 4 * (i / 3)); Int(l, 0x130 + 4 * i) = item > 0 && i < 21 ? Int(Equip(h, item), 0x30 + 4 * (i % 3)) : -1; }
	return true;
}
static int Stage() { auto a = Rd<uint8_t*>(pArea); return a ? Rd<int>(a, 0xD328) : 0; }

static DWORD WINAPI Main(void*) {
	bool safe = false, blocked = false;
	for (int i = 0; i < 3000 && !(safe = ProtectSave()); i++) Sleep(10);
	Log(safe ? "the save is read only from here, and the game offline" : "the save cannot be protected: nothing is changed");
	if (!safe) { if (!g_req.autotest.empty()) TerminateProcess(GetCurrentProcess(), 1); return 0; }
	if (!g_req.autotest.empty()) { if (!Mute()) { Log("cannot mute: closed"); TerminateProcess(GetCurrentProcess(), 1); } Log("muted"); SetEvent(g_muted); HookPresent(); PostMessageA(FakeActive(), WM_ACTIVATEAPP, 1, 0); PostMessageA(FakeActive(), WM_ACTIVATE, 1, 0); PostMessageA(FakeActive(), WM_SETFOCUS, 0, 0); }
	for (int last = -1; ; Sleep(100)) {
		// The save is read at the start and again when the player picks "Start": the gear is put back until the hunter is in
		// the village (from there the player may change it). A hunter's data is complete when its equipment box is numbered.
		if (auto a = Rd<uint8_t*>(Rd<uint8_t*>(pUserData), 0xA8); g_req.gear && a && Stage() <= 0)
			for (int i = 0; i < 3; i++) {
				auto h = a + i * 0x26CC00ll;
				if (Int(Equip(h, 2499), 0x8) == 2499 && !Wears(h) && GiveGear(h)) Log("hunter %d: gear worn", i + 1);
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
	if (!g_req.autotest.empty() && !(Replace("combase.dll", "CoCreateInstance", MutedCreate) && Replace("xinput9_1_0.dll", "XInputGetState", FakePad) && Replace("xinput9_1_0.dll", "XInputGetCapabilities", FakeCaps) && Replace("user32.dll", "GetForegroundWindow", FakeActive))) { Log("self-test refused"); TerminateProcess(GetCurrentProcess(), 1); }
	CreateThread(nullptr, 0, Main, nullptr, 0, nullptr);
	return TRUE;
}
