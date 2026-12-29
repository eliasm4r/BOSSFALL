# Self-test of the Nightreign mod: python tools/nightreign-autotest.py ["night 0-7:hero 0-9[:lost]" ...]   (needs Pillow; about 50 s per fight)
# The app's own code (src/prep.js) prepares the fight; the game runs on a hidden Windows desktop (never on screen, never focused) without a
# sound device. A picture of the arena goes to tools/nr-shots/, then the Nightlord (or the player) dies and result.json must say so.
# The player's save must come out unchanged: checked at the end.
import ctypes as C, ctypes.wintypes as W, glob, hashlib, json, os, re, struct, subprocess, sys, time, winreg
from PIL import Image
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
STEAM = winreg.QueryValueEx(winreg.OpenKey(winreg.HKEY_CURRENT_USER, r'Software\Valve\Steam'), 'SteamPath')[0]
os.environ['STEAM'] = STEAM # LEND=1: as a player without a save
libs = re.findall(r'"path"\s+"(.+?)"', open(STEAM + '/steamapps/libraryfolders.vdf', encoding='utf-8').read())
GAME = next(p for p in (l.replace('\\\\', '/') + '/steamapps/common/ELDEN RING NIGHTREIGN' for l in libs) if os.path.exists(p + '/Game/nightreign.exe'))
DIR, OUT = GAME + '/Game/BossFall', ROOT + '/tools/nr-shots'
SAVES, INI = glob.glob(os.environ['APPDATA'] + '/Nightreign/*/NR0000.sl2'), os.environ['APPDATA'] + '/Nightreign/GraphicsConfig.xml'
NR = json.load(open(ROOT + '/src/nightreign.json', encoding='utf-8'))
PREP = "const p=require('./src/prep.js');console.log(JSON.stringify(p.nightreign.pick({lend:!!process.env.LEND,steamId:require('./src/steam.js').currentSteamId(process.env.STEAM),gameDir:()=>process.argv[1],appData:process.env.APPDATA,modsSrc:'src/mods',noAchievements:true},process.argv[2],+process.argv[3],process.argv[4]).run))"

class SI(C.Structure): _fields_ = [('cb', W.DWORD), ('r', W.LPWSTR), ('desk', W.LPWSTR), ('rest', C.c_byte * 80)]
class PI(C.Structure): _fields_ = [('p', W.HANDLE), ('t', W.HANDLE), ('pid', W.DWORD), ('tid', W.DWORD)]
u, k = C.WinDLL('user32'), C.WinDLL('kernel32')
u.CreateDesktopW.restype = W.HANDLE; u.CreateDesktopW.argtypes = [W.LPCWSTR, C.c_void_p, C.c_void_p, W.DWORD, W.DWORD, C.c_void_p]
def start(cmd):
    if not u.CreateDesktopW('bossfall_test', None, None, 0, 0x10000000, None): sys.exit('no hidden desktop: test refused')
    s, p = SI(), PI(); s.cb = C.sizeof(s); s.desk = 'bossfall_test'
    if not k.CreateProcessW(None, C.create_unicode_buffer(cmd), None, None, False, 0, None, DIR, C.byref(s), C.byref(p)): sys.exit('game not started')
running = lambda: 'nightreign.exe' in subprocess.run(['tasklist'], capture_output=True, text=True, errors='replace').stdout
def log():
    try: return open(DIR + '/bossfall.log', encoding='utf-8', errors='replace').read()
    except OSError: return ''
def wait(pattern, seconds):
    end = time.time() + seconds
    while time.time() < end and not re.search(pattern, log()): time.sleep(.3)
    return re.search(pattern, log())
def shot(file):
    if os.path.exists(DIR + '/shot.ok'): os.remove(DIR + '/shot.ok')
    open(DIR + '/shot.txt', 'w').close()
    for _ in range(50):
        if os.path.exists(DIR + '/shot.ok'): break
        time.sleep(.1)
    else: return print('no picture')
    b = open(DIR + '/shot.raw', 'rb').read(); w, h, f = struct.unpack('3i', b[:12])
    Image.frombuffer('RGB', (w, h), b[12:], 'raw', 'BGRX' if f in (87, 88, 91) else 'RGBX', 0, 1).resize((960, 540)).save(file)

def run(arg):
    night, hero, end = (arg.split(':') + ['done'])[:3]; boss = NR['bosses'][int(night)]
    for f in ('bossfall.log', 'pad.txt', 'shot.txt'):
        if os.path.exists(DIR + '/' + f): os.remove(DIR + '/' + f)
    r = subprocess.run(['node', '-e', PREP, GAME, boss, hero, end], cwd=ROOT, capture_output=True, text=True, encoding='utf-8')
    if r.returncode: sys.exit(r.stderr)
    cmd, t = json.loads(r.stdout), time.time()
    start(' '.join(f'"{x}"' for x in [cmd['file'], *cmd['args']]))
    try:
        there = wait(r'in the arena: level (\d+), health (\d+), Nightlord (\d+)', 100); took = round(time.time() - t)
        if there: time.sleep(4); shot(f'{OUT}/{night}_{hero}.jpg'); wait('result: ', 30)
        try: result = json.load(open(DIR + '/result.json', encoding='utf-8'))
        except OSError: result = None
        given = re.findall(r'(weapon|talisman|item) \d+.*: (\d)\n', log())
        good = 'training mode: 0' in log() and re.search(r'stays lost: 1 .*level 15', log()) and there and there[1] == '15' and result == {end: boss} and len(given) == len(NR['heroes'][int(hero)]['hands']) + 5 and all(g[1] == '1' for g in given)
        print('OK  ' if good else 'FAIL', arg, NR['heroes'][int(hero)]['en'], f'| {took} s |', there[0] if there else log().strip().split('\n')[-1], f'| {len(given)} given | result', result, flush=True)
    finally: subprocess.run(['taskkill', '/F', '/IM', 'nightreign.exe'], capture_output=True); time.sleep(3)

if running(): sys.exit('Nightreign is already running')
hashes = lambda: [hashlib.sha1(open(f, 'rb').read()).hexdigest() for f in SAVES]
before, ini = hashes(), open(INI, 'rb').read() if os.path.exists(INI) else None
sys.stdout.reconfigure(encoding='utf-8'); os.makedirs(OUT, exist_ok=True)
try:
    for a in sys.argv[1:] or ['0:0', '1:1', '2:2', '3:3', '4:4', '5:5', '6:6', '7:7', '0:8', '1:9', '2:0:lost']: run(a)
finally:
    if ini is not None: open(INI, 'wb').write(ini)
    print('REAL SAVE UNCHANGED' if hashes() == before else 'REAL SAVE CHANGED!', f'({len(SAVES)} save)')
