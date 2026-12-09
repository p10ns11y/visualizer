import math
def srgb_to_lin(x): return x/12.92 if x<=.04045 else ((x+.055)/1.055)**2.4
def lin_to_srgb(x): return x*12.92 if x<=0.0031308 else 1.055*x**(1/2.4)-.055
def hex_to_rgb(h): h=h.lstrip('#'); return [int(h[i:i+2],16) for i in (0,2,4)]
def hex_to_oklch(h):
    r,g,b=[srgb_to_lin(v/255) for v in hex_to_rgb(h)]
    l=0.4122214708*r+0.5363325363*g+0.0514459929*b
    m=0.2119034982*r+0.6806995451*g+0.1073969566*b
    s=0.0883024619*r+0.2817188376*g+0.6299787005*b
    l,m,s=[x**(1/3) for x in (l,m,s)]
    L=0.2104542553*l+0.7936177850*m-0.0040720468*s
    a=1.9779984951*l-2.4285922050*m+0.4505937099*s
    bb=0.0259040371*l+0.7827717662*m-0.8086757660*s
    return L,math.hypot(a,bb),math.degrees(math.atan2(bb,a))%360
def oklch_to_hex(L,C,H):
    a=C*math.cos(math.radians(H)); b=C*math.sin(math.radians(H))
    l=(L+0.3963377774*a+0.2158037573*b)**3
    m=(L-0.1055613458*a-0.0638541728*b)**3
    s=(L-0.0894841775*a-1.2914855480*b)**3
    r=4.0767416621*l-3.3077115913*m+0.2309699292*s
    g=-1.2684380046*l+2.6097574011*m-0.3413193965*s
    bl=-0.0041960863*l-0.7034186147*m+1.7076147010*s
    out=[]
    for v in (r,g,bl):
        v=min(1,max(0,lin_to_srgb(max(v,0))))
        out.append(round(v*255))
    return '#%02X%02X%02X'%tuple(out)
def lum(h):
    r,g,b=[srgb_to_lin(v/255) for v in hex_to_rgb(h)]
    return 0.2126*r+0.7152*g+0.0722*b
def cr(a,b):
    x,y=lum(a),lum(b); return (max(x,y)+.05)/(min(x,y)+.05)
def blend(fg,alpha,bg):
    f=hex_to_rgb(fg);b=hex_to_rgb(bg)
    return '#%02X%02X%02X'%tuple(round(f[i]*alpha+b[i]*(1-alpha)) for i in range(3))

N={}
N['paper']=oklch_to_hex(.185,.011,72)
N['card']=oklch_to_hex(.235,.012,72)
N['inset']=oklch_to_hex(.210,.012,72)
N['tint']=oklch_to_hex(.285,.032,178)
N['tint-strong']=oklch_to_hex(.315,.038,178)
N['ink']=oklch_to_hex(.945,.012,80)
N['muted']=oklch_to_hex(.770,.020,80)
N['disabled']=oklch_to_hex(.560,.016,76)
N['teal']=oklch_to_hex(.680,.086,180)
N['teal-hover']=oklch_to_hex(.740,.090,180)
N['on-teal']=oklch_to_hex(.185,.020,180)
N['line-ui']=oklch_to_hex(.615,.046,186)
N['warm-line']=oklch_to_hex(.300,.014,72)
N['teal-line']=oklch_to_hex(.420,.040,186)
HUES={'sapphire':(258,.088,.022*0+.040),'emerald':(153,.100,.045),'amethyst':(315,.085,.042),'topaz':(64,.100,.045),'pearl':(75,.022,.016),'garnet':(18,.095,.040),'aquamarine':(205,.080,.042),'peridot':(122,.100,.045),'citrine':(96,.108,.048),'ruby':(14,.125,.046),'onyx':(67,.012,.010),'rose-quartz':(6,.082,.038)}
LM={'sapphire':.66,'emerald':.68,'amethyst':.67,'topaz':.69,'pearl':.70,'garnet':.63,'aquamarine':.68,'peridot':.70,'citrine':.73,'ruby':.65,'onyx':.58,'rose-quartz':.69}
WL=.305
G={}
for n,(h,c,wc) in HUES.items():
    mid=oklch_to_hex(LM[n],c,h); light=oklch_to_hex(WL,wc,h)
    G[n]=(mid,light)
ALPHA=.26

def oklab(h):
    L,C,H=hex_to_oklch(h); return L,C,H
def mix_oklch(a,b,pct):
    La,Ca,Ha=hex_to_oklch(a); Lb,Cb,Hb=hex_to_oklch(b)
    d=((Hb-Ha+180)%360)-180
    t=pct
    return oklch_to_hex(La*(1-t)+Lb*t,Ca*(1-t)+Cb*t,(Ha+d*t)%360)
N['surface-raised']=oklch_to_hex(.265,.012,72)
N['scrim-hex']='#060402'
rows=[]
def add(name,f,b,need,note=''):
    v=cr(f,b); rows.append((name,v,need,v>=need,note))
for g,(m,l) in G.items():
    add(f'ink on {g}-light (dark wash)',N['ink'],l,4.5)
    add(f'muted on {g}-light (dark wash)',N['muted'],l,4.5)
for g,(m,l) in G.items():
    add(f'{g}-mid on dark paper',m,N['paper'],3.0)
    add(f'{g}-mid on dark card',m,N['card'],3.0)
    add(f'{g}-mid on dark inset',m,N['inset'],3.0)
    add(f'{g}-mid on own dark wash (pip or border)',m,l,3.0)
for n,f,b,t in [
 ('ink on paper','ink','paper',4.5),('ink on card','ink','card',4.5),('ink on inset','ink','inset',4.5),('ink on tint','ink','tint',4.5),('ink on tint-strong','ink','tint-strong',4.5),('ink on surface-raised','ink','surface-raised',4.5),
 ('muted on paper','muted','paper',4.5),('muted on card','muted','card',4.5),('muted on inset','muted','inset',4.5),('muted on tint','muted','tint',4.5),('muted on tint-strong','muted','tint-strong',4.5),('muted on surface-raised','muted','surface-raised',4.5),
 ('teal text on paper','teal','paper',4.5),('teal text on card','teal','card',4.5),('teal text on inset','teal','inset',4.5),('teal text on tint','teal','tint',4.5),('teal text on tint-strong','teal','tint-strong',4.5),('teal text on surface-raised','teal','surface-raised',4.5),
 ('on-teal on teal','on-teal','teal',4.5),('on-teal on teal-hover','on-teal','teal-hover',4.5),
 ('ring (teal) on paper','teal','paper',3),('ring (teal) on card','teal','card',3),('ring (teal) on inset','teal','inset',3),('ring (teal) on tint','teal','tint',3),('ring (teal) on tint-strong','teal','tint-strong',3),
 ('teal fill vs paper','teal','paper',3),('teal fill vs card','teal','card',3),
 ('line-ui edge on paper','line-ui','paper',3),('line-ui edge on card','line-ui','card',3),('line-ui edge on inset','line-ui','inset',3),('line-ui edge on tint','line-ui','tint',3),('line-ui edge on tint-strong','line-ui','tint-strong',3),('line-ui edge on surface-raised','line-ui','surface-raised',3)]:
    add(n,N[f],N[b],t)
rl=G['ruby'][1]; rm=G['ruby'][0]
hov=mix_oklch(rl,rm,.10); pr=mix_oklch(rl,rm,.18)
add('ink on danger wash (ruby light)',N['ink'],rl,4.5)
add('ink on danger wash hover',N['ink'],hov,4.5,hov)
add('ink on danger wash pressed',N['ink'],pr,4.5,pr)
add('ruby-mid border on danger wash',rm,rl,3)
add('ruby-mid border on danger wash hover',rm,hov,3,hov)
add('ruby-mid border on danger wash pressed',rm,pr,3,pr)
add('ruby-mid border on card',rm,N['card'],3)
add('ruby-mid border on paper',rm,N['paper'],3)
DANGER=oklch_to_hex(.74,.10,14)
add('deprecated --danger on card',DANGER,N['card'],4.5,DANGER)
add('deprecated --danger on ruby wash',DANGER,rl,4.5,DANGER)
for g,(m,l) in G.items():
    gl=blend(m,ALPHA,N['paper']); rows.append((f'{g} glow on paper (decoration only)',cr(gl,N['paper']),0,True,gl))
add('dark ink on citrine mid (info: citrine mid never behind type)',N['paper'],G['citrine'][0],4.5)
add('ink on citrine mid (info)',N['ink'],G['citrine'][0],4.5)
add('muted on ruby wash hover (info: ink only)',N['muted'],hov,4.5,hov)
add('ruby-mid as text on card (info: banned by rule)',rm,N['card'],4.5)
scr=blend(N['scrim-hex'],.6,N['paper'])
add('ink on paper under scrim rgba(6,4,2,0.6)',N['ink'],scr,4.5,scr)
f=sum(1 for r in rows if not r[3])
out=[]
for n,v,need,okk,note in rows:
    out.append('%-64s %6.2f  need %-4s %s %s'%(n,v,need if need else '-', 'pass' if okk else 'FAIL', note))
out.append('')
out.append('FAILURES: %d of %d'%(f,len(rows)))
out.append('')
out.append('DARK VALUES')
for k,v in N.items(): out.append('%s %s'%(k,v))
for g,(m,l) in G.items(): out.append('%s mid %s light %s glow rgba(%s,%s)'%(g,m,l,','.join(map(str,hex_to_rgb(m))),ALPHA))
out.append('danger-wash-hover %s pressed %s deprecated-danger %s'%(hov,pr,DANGER))
print('\n'.join(out))
