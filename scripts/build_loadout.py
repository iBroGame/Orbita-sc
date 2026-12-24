#!/usr/bin/env python3
"""Build data/loadout.json from star-citizen.wiki API dumps (game data + UEX prices).
Inputs: tmp/wiki/VW-*.json, tmp/wiki/{Shield,PowerPlant,Cooler,QuantumDrive}-1.json, tmp/veh/<ship>.json,
tmp/uex-vehicles_purchases_prices_all.json. Re-fetch those to refresh."""
import json, glob, re, os
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
T = os.path.join(ROOT, 'tmp')

def slug(s):
    return re.sub(r'[^a-z0-9]+', '-', s.lower()).strip('-')

def shops(item):
    out = {}
    for p in ((item.get('uex_prices') or {}).get('purchase') or []):
        price = p.get('price_buy') or 0
        if price <= 0:
            continue
        name = p.get('terminal_name') or '?'
        loc = p.get('starmap_location') or {}
        sysn = loc.get('star_system_name') or ''
        if name not in out or out[name]['p'] > price:
            out[name] = {'t': name, 'sys': sysn, 'p': int(round(price))}
    return sorted(out.values(), key=lambda x: x['p'])[:4]

def sig(item):
    st = ((item.get('resource_network') or {}).get('states') or [{}])[0]
    s = st.get('signature') or {}
    return round(s.get('em') or 0), round(s.get('ir') or 0)

def usage(item, key):
    u = ((item.get('resource_network') or {}).get('usage') or {}).get(key) or {}
    return u.get('min') or 0, u.get('max') or 0

def maker(item):
    return (item.get('manufacturer') or {}).get('name') or item.get('manufacturer_description') or ''

def base(item, typ):
    em, ir = sig(item)
    sh = shops(item)
    return {
        'id': slug(item['name']) + '-s' + str(item['size']),
        'name': item['name'], 'maker': maker(item), 'type': typ, 'size': int(item['size']),
        'grade': item.get('grade') or '', 'cls': item.get('class') or '',
        'em': em, 'ir': ir,
        'price': sh[0]['p'] if sh else None, 'shops': sh,
    }

def dmg_type(t):
    t = (t or '').lower()
    if 'distortion' in t: return 'distortion'
    if any(k in t for k in ('laser', 'neutron', 'tachyon', 'plasma')): return 'energy'
    if any(k in t for k in ('ballistic', 'mass driver')): return 'ballistic'
    return None

comps = {}
def add(c):
    old = comps.get(c['id'])
    if old is None or (old['price'] is None and c['price'] is not None):
        comps[c['id']] = c

W = []
for f in sorted(glob.glob(os.path.join(T, 'wiki/VW-*.json'))):
    W += json.load(open(f))['data']
for x in W:
    v = x.get('vehicle_weapon') or {}
    t = v.get('type') or ''
    d = dmg_type(t)
    if not d or 'turret' in t.lower() or 'beam' in t.lower() or not x.get('size'):
        continue
    dm = v.get('damage') or {}
    burst = dm.get('burst') or 0
    if burst <= 0:
        continue
    ammo = v.get('ammunition') or {}
    c = base(x, 'weapon')
    pmin, pmax = usage(x, 'power')
    kind = 'repeater' if 'repeater' in t.lower() else 'cannon' if 'canon' in t.lower() or 'cannon' in t.lower() else 'gatling' if 'gatling' in t.lower() else 'scattergun' if 'scatter' in t.lower() else 'other'
    c.update({
        'kind': kind, 'wtype': t, 'damage': d,
        'burstDps': round(burst, 1), 'sustainedDps': round(dm.get('sustained_60s') or burst, 1),
        'alpha': round(v.get('damage_per_shot') or dm.get('alpha_total') or 0, 1),
        'speed': round(ammo.get('speed') or 0), 'range': round(v.get('range') or ammo.get('range') or 0),
        'rpm': round(v.get('rpm') or 0), 'ammo': int(v.get('capacity') or 0) if d != 'energy' else None,
        'power': round(pmax, 2),
    })
    add(c)

def load(name):
    return json.load(open(os.path.join(T, 'wiki/%s-1.json' % name)))['data']

for x in load('Shield'):
    s = x.get('shield') or {}
    if not s.get('max_health'): continue
    c = base(x, 'shield')
    pmin, pmax = usage(x, 'power'); cmin, cmax = usage(x, 'coolant')
    rn = (x.get('resource_network') or {}).get('states') or [{}]
    ranges = [{'start': r['start'], 'mod': r['modifier']} for r in (rn[0].get('power_ranges') or []) if r.get('register_range')]
    c.update({'hp': round(s['max_health']), 'regen': round(s.get('regen_rate') or 0),
              'downDelay': (s.get('regen_delay') or {}).get('downed'), 'dmgDelay': (s.get('regen_delay') or {}).get('damage'),
              'powerMin': pmin, 'power': pmax, 'coolant': cmax, 'ranges': ranges})
    add(c)
for x in load('PowerPlant'):
    p = x.get('power_plant') or {}
    gen = p.get('power_segment_generation') or ((x.get('resource_network') or {}).get('generation') or {}).get('power')
    if not gen: continue
    c = base(x, 'power'); cmin, cmax = usage(x, 'coolant')
    c.update({'segments': gen, 'coolant': cmax, 'power': 0})
    add(c)
for x in load('Cooler'):
    k = x.get('cooler') or {}
    gen = k.get('coolant_segment_generation') or ((x.get('resource_network') or {}).get('generation') or {}).get('coolant')
    if not gen: continue
    c = base(x, 'cooler'); pmin, pmax = usage(x, 'power')
    c.update({'coolantGen': gen, 'power': pmax})
    add(c)
for x in load('QuantumDrive'):
    q = x.get('quantum_drive') or {}
    sj = q.get('standard_jump') or {}
    if not sj.get('drive_speed'): continue
    c = base(x, 'quantum'); pmin, pmax = usage(x, 'power'); cmin, cmax = usage(x, 'coolant')
    c.update({'speedKms': round(sj['drive_speed'] / 1000), 'spool': sj.get('spool_up_time'), 'cooldown': sj.get('cooldown_time'),
              'fuelPerGm': q.get('quantum_fuel_requirement'), 'power': pmax, 'coolant': cmax})
    add(c)

# ships
def ship_sig(d):
    em = d.get('emission') or {}
    sg = d.get('signature') or {}
    arm = d.get('armor') or {}
    if not em.get('ir') and not em.get('em_idle'): return None
    return {
        'ir': em.get('ir'), 'em': em.get('em_idle'), 'emNav': em.get('em_max'), 'irNav': sg.get('ir_quantum'),
        'cs': d.get('cross_section_max'), 'csFaces': d.get('cross_section'),
        'hull': {'ir': arm.get('signal_infrared') or 1, 'em': arm.get('signal_electromagnetic') or 1, 'cs': arm.get('signal_cross_section') or 1},
        'emGroups': sg.get('em_groups_shields') or {},
        'emQd': (sg.get('em_groups_quantum') or {}).get('QuantumDrive', 0),
    }
STOCK_TYPES = {'shield_generators': 'shield', 'coolers': 'cooler', 'power_plants': 'power', 'quantum_drives': 'quantum'}
def stock_mods(d):
    out = {}
    for c in d.get('components') or []:
        t = STOCK_TYPES.get(c.get('type'))
        if not t: continue
        n = (c.get('mounts') or 1) * (c.get('quantity') or 1)
        cand = [x for x in comps.values() if x['type'] == t and x['name'].lower() == (c.get('name') or '').lower()]
        sz = str(c.get('size') or '')
        cand = [x for x in cand if str(x['size']) == sz] or cand
        if not cand: continue
        o = out.setdefault(t, {'em': 0, 'ir': 0, 'n': 0})
        o['em'] += cand[0]['em'] * n; o['ir'] += cand[0]['ir'] * n; o['n'] += n
    return out
uexv = json.load(open(os.path.join(T, 'uex-vehicles_purchases_prices_all.json')))['data']
fit_ships = json.load(open(os.path.join(ROOT, 'data/ships.json')))
if isinstance(fit_ships, dict): fit_ships = fit_ships['ships']
ships = {}
for s in fit_ships:
    f = os.path.join(T, 'veh/%s.json' % s['id'])
    if not os.path.exists(f): continue
    d = json.load(open(f))
    pw = d.get('power') or {}
    g = pw.get('used_segments_grouped') or {}
    pools = d.get('power_pools') or {}
    arm = d.get('armor') or {}
    defl = arm.get('deflection') or {}
    purchase = shops(d)
    if not purchase:
        names = {d.get('name', '').lower(), s['name'].lower()}
        rows = [r for r in uexv if (r.get('vehicle_name') or '').lower() in names and (r.get('price_buy') or 0) > 0]
        purchase = sorted([{'t': r['terminal_name'], 'sys': '', 'p': int(r['price_buy'])} for r in rows], key=lambda r: r['p'])[:4]
    ships[s['id']] = {
        'wikiName': d.get('name'),
        'weaponPool': (pools.get('WeaponGun') or {}).get('size') or 0,
        'engines': g.get('FlightController', 0), 'radar': g.get('Radar', 0), 'lifeSupport': g.get('LifeSupportGenerator', 0),
        'other': round(sum(v for k, v in g.items() if k in ('TractorBeam',)), 2),
        'stockSegments': pw.get('generation_segments'),
        'coolStock': (d.get('cooling') or {}).get('generation_segments'),
        'armorHp': arm.get('health'), 'deflPhys': defl.get('physical'), 'deflEnergy': defl.get('energy'),
        'qtFuel': (d.get('quantum') or {}).get('quantum_fuel_capacity'),
        'shieldFace': d.get('shield_face_type'),
        'purchase': purchase,
        'flight': {
            'scm': (d.get('speed') or {}).get('scm'),
            'boost': (d.get('speed') or {}).get('boost_forward'),
            'nav': (d.get('speed') or {}).get('max'),
            'toScm': (d.get('speed') or {}).get('zero_to_scm'),
            'pitch': (d.get('agility') or {}).get('pitch'),
            'yaw': (d.get('agility') or {}).get('yaw'),
            'roll': (d.get('agility') or {}).get('roll'),
            'pitchBoost': (d.get('agility') or {}).get('pitch_boosted'),
            'yawBoost': (d.get('agility') or {}).get('yaw_boosted'),
            'rollBoost': (d.get('agility') or {}).get('roll_boosted'),
        },
        'stockPower': g,
        'stockCoolingUse': (d.get('cooling') or {}).get('used_segments_shields'),
        'emPerSegment': (d.get('signature') or {}).get('em_per_segment'),
        'sig': ship_sig(d),
        'stockMods': stock_mods(d),
    }
version = W[0].get('version') if W else ''
out = {'patch': version, 'source': 'star-citizen.wiki API (game data) + UEX prices', 'components': sorted(comps.values(), key=lambda c: (c['type'], c['size'], c['name'])), 'ships': ships}
json.dump(out, open(os.path.join(ROOT, 'data/loadout.json'), 'w'), ensure_ascii=False, separators=(',', ':'))
from collections import Counter
print(version, len(comps), Counter(c['type'] for c in comps.values()), 'buyable', sum(1 for c in comps.values() if c['price']), 'ships', len(ships))
