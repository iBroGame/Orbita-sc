#!/usr/bin/env python3
"""One-off data additions for the Run screen: ship holds, ground gem prices, missing refinery ores."""
import json
root='/workspace/orbita-sc/'
# ship holds (SCU of ore the head ship carries)
m=json.load(open(root+'data/mining.json'))
holds={'roc':1,'roc-ds':1,'prospector':32,'mole':96,'golem':32}
for s in m['ships']: s['holdScu']=holds[s['id']]
json.dump(m,open(root+'data/mining.json','w'),indent=2,ensure_ascii=False)
# ground gem prices (community average per SCU)
o=json.load(open(root+'data/ores.json'))
price={'aphorite':102900,'dolivine':147600,'hadanite':564500,'janalite':1600000,'jaclium':22700000,'sadaryx':500000,'saldynium':34000000,'beradom':150600,'feynmaline':355700,'glacosite':103000,'carinite':None}
for g in o['groundOres']: g['sellPrice']=price[g['id']]
json.dump(o,open(root+'data/ores.json','w'),indent=1)
# refinery: add ship ores missing from the dataset
r=json.load(open(root+'data/refinery.json'))
have={x['id'] for x in r['ores']}
add=[('stileron','Stileron',136000,6.0,0.92,True),('savrilium','Savrilium',120000,6.0,0.92,True),('ouratite','Ouratite',44200,4.8,0.96,False),
 ('riccite','Riccite',70300,4.8,0.92,True),('lindinium','Lindinium',47400,4.8,0.92,True),('aslarite','Aslarite',5100,3.2,1,False),
 ('torite','Torite',7400,3.1,1,False),('tin','Tin',3800,2.2,1,False),('silicon','Silicon',2400,2.3,1,False),('ice','Ice',5200,1.8,1,False)]
for id_,name,p,mins,yb,vol in add:
    if id_ in have: continue
    r['ores'].append({'id':id_,'name':name,'sellPrice':p,'minutesPerScu':mins,'yieldBias':yb,'volatile':vol})
r['note']+=' Stileron, Savrilium, Ouratite, Riccite, Lindinium, Aslarite, Torite, Tin, Silicon and Ice use community average prices; their minutes-per-SCU and yield bias are Orbita estimates in line with the other ores.'
json.dump(r,open(root+'data/refinery.json','w'),indent=2,ensure_ascii=False)
print(len(r['ores']))
