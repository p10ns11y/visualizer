import math
def lin(h):
    h=h.lstrip('#')
    def f(x): x/=255; return x/12.92 if x<=.04045 else ((x+.055)/1.055)**2.4
    return [f(int(h[i:i+2],16)) for i in (0,2,4)]
def lum(c): return 0.2126*c[0]+0.7152*c[1]+0.0722*c[2]
def cr(a,b):
    x,y=lum(lin(a)),lum(lin(b)); return (max(x,y)+0.05)/(min(x,y)+0.05)
def blend(fg,alpha,bg):
    f,b=lin(fg),lin(bg)
    def enc(x): return x*12.92 if x<=0.0031308 else 1.055*x**(1/2.4)-0.055
    out=[]
    fs=[int(fg.lstrip('#')[i:i+2],16) for i in (0,2,4)]; bs=[int(bg.lstrip('#')[i:i+2],16) for i in (0,2,4)]
    return '#'+''.join('%02X'%round(fs[i]*alpha+bs[i]*(1-alpha)) for i in range(3))
paper,card,inset,tint,tints='#F3EDE4','#FFF9F0','#F6F0E5','#E2EEE7','#CFE3DA'
ink,muted,teal,tealh,line,white='#1F1B16','#5E574C','#0F5C50','#0B4A40','#5E8782','#FFFFFF'
gems={
'sapphire':('#3A5680','#CAD4E2','stage.asking'),'emerald':('#2A6840','#C9E3D3','stage.editing'),
'amethyst':('#6A4A78','#DACDDF','stage.choosing-tools'),'topaz':('#8F5A22','#E7D7C6','stage.building'),
'pearl':('#7E756A','#E4DCCF','stage.done'),'garnet':('#6E3336','#E2CBCC','actor.you'),
'aquamarine':('#1E6A72','#C6E3E6','actor.agent'),'peridot':('#5F702C','#DDE3C9','moment.open-decision'),
'citrine':('#8F7A18','#E9E2C4','moment.first-answer'),'ruby':('#9A3A48','#E4C9CD','moment.error'),
'onyx':('#3A3530','#D6D3CE','moment.paused'),'rose-quartz':('#9A606C','#DFCDD1','moment.template-change')}
rows=[]
def add(name,f,b,need,note=''):
    v=cr(f,b); rows.append((name,v,need,'pass' if v>=need else 'FAIL',note))
print("## ink and muted on each light wash (need 4.5)")
for g,(m,l,r) in gems.items():
    add(f'ink on {g}-light',ink,l,4.5); add(f'muted on {g}-light',muted,l,4.5)
print("## mid on paper and card (need 3.0)")
for g,(m,l,r) in gems.items():
    add(f'{g}-mid on paper',m,paper,3.0); add(f'{g}-mid on card',m,card,3.0)
print("## mid on its own light wash (pip or border drawn on a wash; need 3.0)")
for g,(m,l,r) in gems.items(): add(f'{g}-mid on {g}-light',m,l,3.0)
print("## teal")
for n,f,b,t in [('teal on paper',teal,paper,4.5),('teal on card',teal,card,4.5),('white on teal',white,teal,4.5),('on-teal #FFF9F0 on teal',card,teal,4.5),
  ('white on teal-hover',white,tealh,4.5),('teal on tint',teal,tint,4.5),('teal on tint-strong',teal,tints,4.5),
  ('teal ring on paper (3:1)',teal,paper,3),('teal ring on card (3:1)',teal,card,3),('teal ring on inset (3:1)',teal,inset,3),
  ('teal fill vs paper (3:1)',teal,paper,3),('teal fill vs card (3:1)',teal,card,3),
  ('line-ui edge on paper (3:1)',line,paper,3),('line-ui edge on card (3:1)',line,card,3),('line-ui edge on inset (3:1)',line,inset,3),('line-ui edge on tint (3:1)',line,tint,3),
  ('ink on paper',ink,paper,4.5),('ink on card',ink,card,4.5),('muted on paper',muted,paper,4.5),('muted on card',muted,card,4.5),('muted on inset',muted,inset,4.5),
  ('ink on tint-strong',ink,tints,4.5),('muted on tint-strong',muted,tints,4.5)]:
    add(n,f,b,t)
print("## destructive control (proposed): ink on ruby-light, ruby-mid border")
add('ink on ruby-light',ink,gems['ruby'][1],4.5)
add('ruby-mid border on card (3:1)',gems['ruby'][0],card,3.0)
add('ruby-mid border on paper (3:1)',gems['ruby'][0],paper,3.0)
rl=gems['ruby'][1]
add('ruby-mid border on ruby-light (3:1)',gems['ruby'][0],rl,3.0)
hov=blend(gems['ruby'][0],0.12,rl); add('ink on ruby-light hover (12% ruby mid)',ink,hov,4.5,hov)
pr=blend(gems['ruby'][0],0.24,rl); add('ink on ruby-light pressed (24% ruby mid)',ink,pr,4.5,pr)
print("## informational: ruby mid as text or as button fill (forbidden by rule)")
add('ruby-mid as text on card (info)',gems['ruby'][0],card,4.5)
add('white on ruby-mid fill (info)',white,gems['ruby'][0],4.5)
add('card on ruby-mid fill (info)',card,gems['ruby'][0],4.5)
print("## citrine")
add('citrine-mid on paper (sheet claims 3.63)',gems['citrine'][0],paper,3.0)
add('ink on citrine-mid (info: why never behind type)',ink,gems['citrine'][0],4.5)
add('card on citrine-mid (info)',card,gems['citrine'][0],4.5)
print("## glow (mid at 32% on paper), non-text, informational")
for g,(m,l,r) in gems.items(): add(f'{g}-glow on paper',blend(m,0.32,paper),paper,1.0,blend(m,0.32,paper))
w=max(len(r[0]) for r in rows)
for r in rows: print(f"{r[0]:{w}} | {r[1]:6.2f} | >= {r[2]} | {r[3]} {r[4]}")
print("## extra pairs used by the plan")
extra=[('ink on tint',ink,tint,4.5),('muted on tint',muted,tint,4.5),('ink on inset',ink,inset,4.5),('teal text on inset',teal,inset,4.5),
 ('line-ui edge on tint-strong (3:1)',line,tints,3),('teal selected edge on tint (3:1)',teal,tint,3),('teal selected edge on tint-strong (3:1)',teal,tints,3),
 ('ruby-mid border on ruby-light hover #DBB8BD (3:1)',gems['ruby'][0],'#DBB8BD',3),('ruby-mid border on ruby-light pressed #D2A7AD (3:1)',gems['ruby'][0],'#D2A7AD',3),
 ('muted on ruby-light hover #DBB8BD',muted,'#DBB8BD',4.5),
 ('ink on scrim-over-paper (#F3EDE4 at 18% ink = scrim)',ink,blend(ink,0.18,paper),4.5)]
for n,f,b,t in extra:
    v=cr(f,b); print(f"{n:60} | {v:6.2f} | >= {t} | {'pass' if v>=t else 'FAIL'}")
print("## audit at 93c01bd")
rl=gems['ruby'][1]
for n,f,b,t in [
 ('[data-error] --danger #A33A2E on ruby-light (claim 4.23)','#A33A2E',rl,4.5),
 ('[data-error] fix: ink on ruby-light',ink,rl,4.5),
 ('[data-error] fix: muted on ruby-light (not chosen)',muted,rl,4.5),
 ('--danger #A33A2E on card (old use)','#A33A2E',card,4.5),
 ('--danger #A33A2E on paper','#A33A2E',paper,4.5),
 ('.log-actor garnet-mid text on card (rule breach, contrast ok)',gems['garnet'][0],card,4.5),
 ('.log-actor aquamarine-mid text on card (rule breach, contrast ok)',gems['aquamarine'][0],card,4.5),
 ('.log-actor fix: ink on card',ink,card,4.5),
 ('.log-actor fix: muted on card',muted,card,4.5),
 ('.log-actor fix chip: ink on garnet-light',ink,gems['garnet'][1],4.5),
 ('.log-actor fix chip: ink on aquamarine-light',ink,gems['aquamarine'][1],4.5),
 ('.log pip: garnet-mid on card (3:1)',gems['garnet'][0],card,3),
 ('.log pip: aquamarine-mid on card (3:1)',gems['aquamarine'][0],card,3),
 ('--warm-line #E3D9C9 on card (input edge today)','#E3D9C9',card,3),
 ('--warm-line #E3D9C9 on paper','#E3D9C9',paper,3),
 ('--warm-line #E3D9C9 on inset','#E3D9C9',inset,3),
 ('--line-ui #5E8782 on card (fix)',line,card,3),
 ('--line-ui #5E8782 on paper (fix)',line,paper,3),
 ('--line-ui #5E8782 on inset (fix)',line,inset,3),
 ('--line-ui #5E8782 on tint (fix)',line,tint,3),
 ('--teal-line #A4C3C0 on card','#A4C3C0',card,3),
 ('ui-sdk: ink on card (--ui-foreground on --ui-background)',ink,card,4.5),
 ('ui-sdk: muted on card (--ui-muted-foreground on background)',muted,card,4.5),
 ('ui-sdk: muted on inset (--ui-muted-foreground on --ui-muted)',muted,inset,4.5),
 ('ui-sdk: on-teal on teal (--ui-primary-foreground on --ui-primary)',card,teal,4.5),
 ('ui-sdk: line-ui on card (--ui-input on background)',line,card,3),
 ('ui-sdk: teal on card (--ui-ring, --ui-ring-border on background)',teal,card,3),
 ('ui-sdk: teal on inset (--ui-ring on --ui-muted)',teal,inset,3)]:
    v=cr(f,b); print(f"{n:72} | {v:6.2f} | >= {t} | {'pass' if v>=t else 'FAIL'}")
