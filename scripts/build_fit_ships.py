#!/usr/bin/env python3
"""Merge wiki-parsed hardpoints (tmp/fit-parsed.json) into data/ships.json.
Cargo / names come from data/trade-ships.json (UEX Corp). Existing hand-curated ships are kept."""
import json, re
root = '/workspace/orbita-sc/'
ships = json.load(open(root + 'data/ships.json'))
trade = json.load(open(root + 'data/trade-ships.json'))['ships']
parsed = json.load(open(root + 'tmp/fit-parsed.json'))
have = {s['id'] for s in ships['ships']}
# Wiki page lists a single cooler for the Redeemer, which cannot carry its six shields; the ship has two S3 coolers.
for p in parsed:
    if p['id'] == 'redeemer': p['comps']['cooler']['n'] = 2
ALIAS = {
 'avenger-titan':'avenger-titan','constellation-andromeda':'mk-iv-andromeda','constellation-aquila':'mk-iv-aquila','constellation-phoenix':'mk-iv-phoenix',
 'hornet-f7c':'f7c-hornet-mk-i','hornet-f7c-m':'f7c-m-super-hornet-mk-i','hercules-a2':'a2-hercules-starlifter','m2-hercules':'m2-hercules-starlifter','aurora-mr':'aurora-mk-i-mr',
 'mercury':'mercury-star-runner','zeus-mk2-cl':'zeus-mk-ii-cl','zeus-mk2-es':'zeus-mk-ii-es','600i-explorer':'600i-explorer','pisces':'c8-pisces',
 'nomad':'nomad','mustang-alpha':'mustang-alpha','a1-spirit':'a1-spirit','c1-spirit':'c1-spirit',
}
PREFIX = ['Aegis ','Anvil ','Drake ','MISC ','RSI ','Crusader ','Origin ','Argo ','Consolidated Outland ','C.O. ']
def find(pid):
    key = ALIAS.get(pid, pid)
    cands = [t for t in trade if t['id'].endswith('-'+key) or t['id']==key]
    cands.sort(key=lambda t: len(t['id']))
    return cands[0] if cands else None
out, missing = [], []
for p in parsed:
    if p['id'] in have: continue
    t = find(p['id'])
    if not t: missing.append(p['id']); 
    name = t['name'] if t else p['id']
    for pre in PREFIX:
        if name.startswith(pre): name = name[len(pre):]; break
    hp = []
    counters = {}
    def add(type_, size, crew):
        k = type_[0]; counters[k] = counters.get(k, 0) + 1
        hp.append({'id': f'{k}{counters[k]}', 'type': type_, 'size': size, 'crew': crew})
    for w in sorted(p['weapons'], key=lambda w: (w['crew'] != 'pilot', -w['size'])): add('weapon', w['size'], w['crew'])
    for typ in ['shield','cooler','power','quantum']:
        c = p['comps'][typ]
        for _ in range(c['n']): add(typ, c['size'], 'pilot')
    crew = (t or {}).get('crew') or 1
    out.append({'id': p['id'], 'name': name, 'maker': p['maker'], 'cargoScu': (t or {}).get('scu', 0), 'quantumFuelScu': p['qf'] or 1.0, 'crew': crew, 'hardpoints': hp})
# Galaxy: official layout (3 remote turrets x 2 S5, S3 shields/coolers/power/QD) and cargo module
for s in ships['ships']:
    if s['id'] == 'galaxy':
        s['name'] = 'Galaxy'; s['cargoScu'] = 64; s['quantumFuelScu'] = s.get('quantumFuelScu', 6)
        s['modules'] = [{'id':'base','scu':64},{'id':'cargo','scu':720}]
        s['hardpoints'] = ([{'id': f'w{i}','type':'weapon','size':5,'crew':'turret'} for i in range(1,7)] +
          [{'id':'s1','type':'shield','size':3,'crew':'pilot'},{'id':'s2','type':'shield','size':3,'crew':'pilot'},
           {'id':'c1','type':'cooler','size':3,'crew':'pilot'},{'id':'c2','type':'cooler','size':3,'crew':'pilot'},
           {'id':'p1','type':'power','size':3,'crew':'pilot'},{'id':'p2','type':'power','size':3,'crew':'pilot'},
           {'id':'q1','type':'quantum','size':3,'crew':'pilot'}])
    if s['id'] == 'corsair' and False: pass
ships['ships'] += out
ships['ships'].sort(key=lambda s: s['name'].lower())
ships['note'] = ("Hardpoint sizes follow public vehicle pages (starcitizen.tools, Alpha 4.10.3). Ships marked 'wiki' were imported automatically: "
  "large-ship hardpoints of size 4+ for shields/coolers/power/quantum are not in the component catalog, so Reclaimer, Polaris, Perseus, Hull C/D and similar capital hulls are not listed. "
  "Edit this file when a patch moves a mount.")
json.dump(ships, open(root + 'data/ships.json','w'), indent=1, ensure_ascii=False)
print(len(ships['ships']), 'fit ships; unmatched cargo lookups:', missing)
print([ (o['id'],o['name'],o['cargoScu']) for o in out][:60])
