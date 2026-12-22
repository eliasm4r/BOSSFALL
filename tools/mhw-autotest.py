# Self-test of the Monster Hunter: World mod: python tools/mhw-autotest.py ["Boss:class 0-13" ...]   (needs Pillow; about 80 s per boss)
# The game runs on a hidden Windows desktop (never on screen, never focused), muted by the mod before its first sound.
# A fake pad goes from the title screen to the village and opens the equipment screen; the pictures, taken by the mod
# itself, go to tools/mhw-shots/. The player's save must come out unchanged: checked at the end.
import ctypes as C, ctypes.wintypes as W, glob, hashlib, json, os, re, shutil, struct, subprocess, sys, time, winreg
from PIL import Image
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
STEAM = winreg.QueryValueEx(winreg.OpenKey(winreg.HKEY_CURRENT_USER, r'Software\Valve\Steam'), 'SteamPath')[0]
libs = re.findall(r'"path"\s+"(.+?)"', open(STEAM + '/steamapps/libraryfolders.vdf', encoding='utf-8').read())
GAME = next(p for p in (l.replace('\\\\', '/') + '/steamapps/common/Monster Hunter World' for l in libs) if os.path.exists(p + '/MonsterHunterWorld.exe'))
DIR, INI = GAME + '/BossFall', GAME + '/graphics_option.ini'
SAVES = glob.glob(STEAM + '/userdata/*/582010/remote/SAVEDATA1000')
OUT = ROOT + '/tools/mhw-shots'
PAD = dict(UP=1, DOWN=2, RIGHT=8, START=0x10, A=0x1000, B=0x2000)

class SI(C.Structure): _fields_ = [('cb', W.DWORD), ('r', W.LPWSTR), ('desk', W.LPWSTR), ('rest', C.c_byte * 80)]
class PI(C.Structure): _fields_ = [('p', W.HANDLE), ('t', W.HANDLE), ('pid', W.DWORD), ('tid', W.DWORD)]
def start():
    u, k = C.WinDLL('user32'), C.WinDLL('kernel32')
    u.CreateDesktopW.restype = W.HANDLE; u.CreateDesktopW.argtypes = [W.LPCWSTR, C.c_void_p, C.c_void_p, W.DWORD, W.DWORD, C.c_void_p]
    if not u.CreateDesktopW('bossfall_test', None, None, 0, 0x10000000, None): sys.exit('no hidden desktop: test refused')
    os.environ['SteamAppId'] = os.environ['SteamGameId'] = '582010'
    s, p = SI(), PI(); s.cb = C.sizeof(s); s.desk = 'bossfall_test'
    if not k.CreateProcessW(GAME + '/MonsterHunterWorld.exe', None, None, None, False, 0, None, GAME, C.byref(s), C.byref(p)): sys.exit('game not started')
    return p.pid
def log():
    try: return open(DIR + '/bossfall.log', encoding='utf-8', errors='replace').read()
    except OSError: return ''
def pad(*buttons, wait=1.0):
    for b in buttons:
        open(DIR + '/pad.txt', 'w').write('%x' % PAD[b]); time.sleep(.15); open(DIR + '/pad.txt', 'w').write('0'); time.sleep(wait)
def shot(file):
    if os.path.exists(DIR + '/shot.ok'): os.remove(DIR + '/shot.ok')
    open(DIR + '/shot.txt', 'w').close()
    for _ in range(50):
        if os.path.exists(DIR + '/shot.ok'): break
        time.sleep(.1)
    else: return print('no picture')
    b = open(DIR + '/shot.raw', 'rb').read(); w, h, f = struct.unpack('3i', b[:12])
    Image.frombuffer('RGB', (w, h), b[12:], 'raw', 'BGRX' if f in (87, 88, 91) else 'RGBX', 0, 1).save(file)

def run(arg):
    boss, cls = (arg.split(':') + ['0'])[:2]
    drawn = json.loads(subprocess.run(['node', '-e', "console.log(JSON.stringify(require('./src/prep.js').mhwLoadout(process.argv[1], +process.argv[2])))", boss, cls], cwd=ROOT, capture_output=True, text=True, encoding='utf-8').stdout)
    for f in ('bossfall.log', 'pad.txt'):
        if os.path.exists(DIR + '/' + f): os.remove(DIR + '/' + f)
    open(DIR + '/request.txt', 'w').write(f"until {int(time.time()) + 600}\nboss {boss}\nset {' '.join(map(str, drawn['set']))}\nnoachievements\nautotest look\n")
    pid = start()
    try:
        end = time.time() + 110
        while time.time() < end and not re.search(r'stage [1-9]', log()): pad('A', wait=.4) if 'pad read' in log() else time.sleep(.5)
        time.sleep(9)
        pad('B', 'A', 'B', 'B', wait=.8); pad('START', wait=1.5); pad('UP', wait=.6); shot(f'{OUT}/{boss}_{cls}_state.png'); pad('A', wait=2); shot(f'{OUT}/{boss}_{cls}_gear.png')
        l = log()
        s = drawn['show']; print(arg, '->', 'GEAR WORN' if re.search(r'stage [1-9]\d*, gear worn: 1', l) else 'GEAR NOT WORN', '|', s['weapon'], [p['name'] for p in s['armor']], [j['name'] for j in s['jewels']], '| save writes ignored:', l.count('save write ignored'), '| achievements blocked:', 'achievements blocked' in l, flush=True)
    finally: subprocess.run(['taskkill', '/F', '/PID', str(pid)], capture_output=True); time.sleep(3)

if 'MonsterHunterWorld.exe' in subprocess.run(['tasklist'], capture_output=True, text=True, errors='replace').stdout: sys.exit('Monster Hunter is already running')
dll = GAME + '/dinput8.dll'
if os.path.exists(dll) and b'BOSSFALL for Monster Hunter' not in open(dll, 'rb').read(): sys.exit('another dinput8.dll is installed')
hashes = lambda: [hashlib.sha1(open(f, 'rb').read()).hexdigest() for f in SAVES]
before, ini = hashes(), open(INI, 'rb').read() if os.path.exists(INI) else None
sys.stdout.reconfigure(encoding='utf-8'); os.makedirs(OUT, exist_ok=True); os.makedirs(DIR, exist_ok=True)
shutil.copyfile(ROOT + '/mods-src/mhw/BossFall/dinput8.dll', dll)
try:
    p = open(GAME + '/graphics_option_preset.ini').read().split('[GraphicsOption_0]')[1].split('[GraphicsOption_1]')[0]
    for boss in sys.argv[1:] or ['Teostra:0', 'Fatalis:10']:
        open(INI, 'w').write('[GraphicsOption]' + p.replace('ScreenMode=Borderless', 'ScreenMode=Windowed').replace('1920x1080', '1280x720').replace('FrameRate=60', 'FrameRate=30'))
        run(boss)
finally: # the player's video settings and sound come back
    subprocess.run(['powershell', '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', ROOT + '/tools/unmute-games.ps1'])
    if ini is not None: open(INI, 'wb').write(ini)
    elif os.path.exists(INI): os.remove(INI)
    print('REAL SAVE UNCHANGED' if hashes() == before else 'REAL SAVE CHANGED!', f'({len(SAVES)} save)')
