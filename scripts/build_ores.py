#!/usr/bin/env python3
"""Builds data/ores.json: per-ore scan signatures, primary/secondary composition and cluster limits.
Sources (community, read Dec 2026): STARVEIN signature reference, Strata scan chart (instability / resistance),
Dystopian Dynasty DCal Sig (largest observed cluster). Edit after a patch."""
import json
root = '/workspace/orbita-sc/'
strata = {r['name']: r for r in json.load(open(root + 'tmp/strata-ores.json'))}
# name: (secondary list [(ore, lo, hi)], dominant share, largest observed cluster)
D = {
 'Quantainium': ([('Beryl',10,20)], (40,80), 2), 'Stileron': ([('Taranite',10,20)], (40,80), 2), 'Savrilium': ([('Gold',10,20)], (40,80), 2),
 'Ouratite': ([('Agricium',10,20)], (40,80), 3), 'Riccite': ([('Laranite',10,20)], (40,80), 3), 'Lindinium': ([('Tungsten',10,20)], (40,80), 3),
 'Beryl': ([], (50,100), 4), 'Taranite': ([], (50,100), 4),
 'Borase': ([('Gold',5,10),('Bexalite',5,10)], (40,80), 4), 'Gold': ([('Borase',5,10),('Bexalite',5,10)], (40,80), 4), 'Bexalite': ([('Gold',5,10),('Borase',5,10)], (40,80), 6),
 'Laranite': ([('Tungsten',10,20)], (40,80), 5), 'Aslarite': ([('Titanium',5,10),('Agricium',5,10)], (40,80), 5),
 'Titanium': ([('Aslarite',5,10),('Agricium',5,10)], (40,80), 5), 'Tungsten': ([('Laranite',10,20)], (40,80), 5),
 'Agricium': ([('Titanium',5,10),('Aslarite',5,10)], (40,80), 5), 'Torite': ([], (50,100), 5),
 'Hephaestanite': ([('Quartz',5,10),('Silicon',5,10)], (40,80), 6), 'Tin': ([('Copper',10,20)], (40,80), 6),
 'Quartz': ([('Hephaestanite',5,10),('Silicon',5,10)], (40,80), 6), 'Corundum': ([('Aluminum',10,20)], (40,80), 6),
 'Copper': ([('Tin',10,20)], (40,80), 6), 'Silicon': ([('Hephaestanite',5,10),('Quartz',5,10)], (40,80), 6),
 'Iron': ([], (50,100), 6), 'Aluminum': ([('Corundum',10,20)], (40,80), 6), 'Ice': ([], (50,100), 6),
}
sid = lambda n: n.lower()
ship = []
for name, (sec, share, mx) in D.items():
    s = strata[name]
    ship.append({'id': sid(name), 'name': name, 'rarity': s['rarity'].lower(), 'rs': s['rs'], 'instability': s['instability'], 'resistance': s['resistance'],
      'primaryShare': list(share), 'secondary': [{'id': sid(o), 'share': [lo, hi]} for o, lo, hi in sec], 'maxCluster': mx})
ground = [(n, 'hand') for n in ['Aphorite','Dolivine','Hadanite','Janalite','Jaclium','Sadaryx','Saldynium']] + [(n, 'roc') for n in ['Beradom','Carinite','Feynmaline','Glacosite']]
PRICE = {'Aphorite':102900,'Dolivine':147600,'Hadanite':564500,'Janalite':1600000,'Jaclium':22700000,'Sadaryx':500000,'Saldynium':34000000,'Beradom':150600,'Feynmaline':355700,'Glacosite':103000,'Carinite':None}
out = {
  'patch': '4.10.3-community',
  'note': 'Ship-mining signatures identify the dominant (primary) ore of a rock; a cluster scans as base RS x rocks. Ground deposits (ROC 4000, hand 3000) only reveal size; the mineral depends on location. Instability and resistance are community modifiers (resistance -1..1, instability 0..1000).',
  'clusterSizes': [1,2,3,4,5,6,8],
  'ground': {'hand': 3000, 'roc': 4000},
  'shipOres': ship,
  'groundOres': [{'id': sid(n), 'name': n, 'class': c, 'sellPrice': PRICE[n]} for n, c in ground],
}
json.dump(out, open(root + 'data/ores.json', 'w'), indent=1)
print(len(ship), len(ground))
