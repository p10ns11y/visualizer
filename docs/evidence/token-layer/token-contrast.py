import math, sys
def oklch_to_lin(L,C,h):
    a=C*math.cos(math.radians(h)); b=C*math.sin(math.radians(h))
    l_=L+0.3963377774*a+0.2158037573*b; m_=L-0.1055613458*a-0.0638541728*b; s_=L-0.0894841775*a-1.2914855480*b
    l,m,s=l_**3,m_**3,s_**3
    r=4.0767416621*l-3.3077115913*m+0.2309699292*s
    g=-1.2684380046*l+2.6097574011*m-0.3413193965*s
    bb=-0.0041960863*l-0.7034186147*m+1.7076147010*s
    return [max(0,min(1,x)) for x in (r,g,bb)]
def lum(c): return 0.2126*c[0]+0.7152*c[1]+0.0722*c[2]
def cr(a,b):
    x,y=lum(a),lum(b)
    return (max(x,y)+0.05)/(min(x,y)+0.05)
def hexof(c):
    def enc(x): return x*12.92 if x<=0.0031308 else 1.055*x**(1/2.4)-0.055
    return '#'+''.join('%02X'%round(max(0,min(1,enc(v)))*255) for v in c)
def hexlin(h):
    h=h.lstrip('#')
    def lin(x): x/=255; return x/12.92 if x<=.04045 else ((x+.055)/1.055)**2.4
    return [lin(int(h[i:i+2],16)) for i in (0,2,4)]
def mix(o,t,p):
    L,C,h=o; L2,C2,h2=t
    return (L*(1-p)+L2*p, C*(1-p)+C2*p, h)
def over(fg,alpha,bg): return [fg[i]*alpha+bg[i]*(1-alpha) for i in range(3)]
BLACK=(0,0,0); WHITE=(1,0,0)
light=dict(
 bg=(0.945,0.003,265), surface=(0.985,0.002,265), raised=(0.995,0.001,265), field=(0.96,0.003,265),
 fg=(0.22,0.005,265), muted=(0.48,0.008,265), primary=(0.53,0.15,268), onprimary=(0.99,0.003,268),
 ring=(0.50,0.15,268), edge=(0.60,0.01,265), danger=(0.5,0.19,25), ondanger=(0.99,0.003,25),
 accent=(0.92,0.004,265), canvas=(0.975,0.002,265))
dark=dict(
 bg=(0.2301,0.0025,248), surface=(0.255,0.003,265), raised=(0.275,0.003,265), field=(0.225,0.003,265),
 fg=(0.9,0.004,265), muted=(0.77,0.006,265), primary=(0.8,0.085,268), onprimary=(0.22,0.025,268),
 ring=(0.8,0.085,268), edge=(0.56,0.006,265), danger=(0.74,0.14,20), ondanger=(0.22,0.03,20),
 accent=(0.385,0.004,265), canvas=(0.24,0.003,265))
rows=[]
def check(theme,name,f,b,t):
    v=cr(f,b); rows.append((theme,name,v,t,'pass' if v>=t else 'FAIL'))
for theme,P,mixto in (('light',light,BLACK),('dark',dark,WHITE)):
    c={k:oklch_to_lin(*v) for k,v in P.items()}
    hover=oklch_to_lin(*mix(P['primary'],mixto,0.10)); press=oklch_to_lin(*mix(P['primary'],mixto,0.18))
    dhover=oklch_to_lin(*mix(P['danger'],mixto,0.10))
    sel=oklch_to_lin(*mix(P['surface'],P['primary'],0.14)) if False else None
    Ls,Cs,hs=P['surface']; Lp,Cp,hp=P['primary']
    selected=oklch_to_lin(Ls*0.9+Lp*0.1, Cs*0.9+Cp*0.1, hp)
    for bgk in ('bg','surface','raised','field','accent'):
        check(theme,f'fg on {bgk}',c['fg'],c[bgk],4.5)
        check(theme,f'muted on {bgk}',c['muted'],c[bgk],4.5)
    check(theme,'fg on selected (primary 10% into surface)',c['fg'],selected,4.5)
    check(theme,'primary text on selected',c['primary'],selected,4.5 if theme=='light' else 4.5)
    check(theme,'onprimary on primary',c['onprimary'],c['primary'],4.5)
    check(theme,'onprimary on primary hover (10% mix)',c['onprimary'],hover,4.5)
    check(theme,'onprimary on primary pressed (18% mix)',c['onprimary'],press,4.5)
    check(theme,'primary text/link on bg',c['primary'],c['bg'],4.5)
    check(theme,'primary text/link on surface',c['primary'],c['surface'],4.5)
    check(theme,'danger text on surface',c['danger'],c['surface'],4.5)
    check(theme,'danger text on bg',c['danger'],c['bg'],4.5)
    check(theme,'ondanger on danger',c['ondanger'],c['danger'],4.5)
    check(theme,'ondanger on danger hover',c['ondanger'],dhover,4.5)
    for bgk in ('bg','surface','raised','field','canvas'):
        check(theme,f'ring on {bgk} (non-text)',c['ring'],c[bgk],3.0)
    for bgk in ('bg','surface','raised'):
        check(theme,f'control edge on {bgk} (non-text)',c['edge'],c[bgk],3.0)
    check(theme,'control edge on field fill (non-text)',c['edge'],c['field'],3.0)
    check(theme,'danger edge on field (non-text, error)',c['danger'],c['field'],3.0)
    check(theme,'primary fill vs surface (non-text, selected chip/button)',c['primary'],c['surface'],3.0)
    check(theme,'primary fill vs bg (non-text)',c['primary'],c['bg'],3.0)
    print(f"\n[{theme} hex fallbacks]")
    for k,v in P.items(): print(f"  {k}: oklch({v[0]} {v[1]} {v[2]}) -> {hexof(oklch_to_lin(*v))}")
    print(f"  primary-hover -> {hexof(hover)}  primary-pressed -> {hexof(press)}  selected -> {hexof(selected)}")
print()
for r in rows: print(f"{r[0]:5} | {r[1]:58} | {r[2]:6.2f} | >= {r[3]} | {r[4]}")
print("\n[current main, hex, unchanged aliases]")
cur={'paper':'#F3EDE4','card':'#FFF9F0','teal':'#0F5C50','line-ui':'#5E8782','ink':'#1F1B16','muted':'#5E574C','danger':'#A33A2E','on-teal':'#FFF9F0','inset':'#F6F0E5'}
C={k:hexlin(v) for k,v in cur.items()}
for n,f,b,t in [('ink on paper','ink','paper',4.5),('muted on paper','muted','paper',4.5),('on-teal on teal','on-teal','teal',4.5),('teal ring on paper','teal','paper',3),('teal ring on card','teal','card',3),('line-ui edge on paper','line-ui','paper',3),('line-ui edge on card','line-ui','card',3),('line-ui edge on inset','line-ui','inset',3),('danger on card','danger','card',4.5)]:
    v=cr(C[f],C[b]); print(f"main  | {n:58} | {v:6.2f} | >= {t} | {'pass' if v>=t else 'FAIL'}")
