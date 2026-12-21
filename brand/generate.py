import math, json
from PIL import Image
OUT='/mnt/user-data/outputs/sundog-brand/'
PLUM='#3B2F5B'; DEEP='#2E2449'; CREAM='#FFF6E9'; PEACH='#F7C7A4'; BLUSH='#F2BDB0'
ROSE='#E8828C'; BUTTER='#FFE29A'; LBUTTER='#FFF3C4'; LAV='#BDB0E6'; RING='#6F5F9E'; AMBER='#F2A65A'; WHITE='#FFFFFF'

def disc(g,cx,cy,r,col):
    for y in range(g.h):
        for x in range(g.w):
            if math.hypot(x-cx,y-cy)<=r: g.p[(x,y)]=col
class G:
    def __init__(s,w,h): s.w,s.h,s.p=w,h,{}
    def fill(s,col):
        for y in range(s.h):
            for x in range(s.w): s.p[(x,y)]=col
    def mask_round(s,r):
        for y in range(s.h):
            for x in range(s.w):
                dx=max(r-0.5-x, x-(s.w-1-r+0.5),0); dy=max(r-0.5-y, y-(s.h-1-r+0.5),0)
                if dx>0 and dy>0 and math.hypot(dx,dy)>r: s.p.pop((x,y),None)
    def blit(s,o,ox,oy):
        for (x,y),c in o.p.items(): s.p[(x+ox,y+oy)]=c
    def svg(s,unit=1,bg=None,pad=0,extra=''):
        W=(s.w+2*pad)*unit; H=(s.h+2*pad)*unit
        out=[f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" width="{W}" height="{H}" shape-rendering="crispEdges">{extra}']
        if bg: out.append(f'<rect width="{W}" height="{H}" fill="{bg}"/>')
        for y in range(s.h):
            x=0
            while x<s.w:
                c=s.p.get((x,y))
                if c is None: x+=1; continue
                x2=x
                while s.p.get((x2+1,y))==c: x2+=1
                out.append(f'<rect x="{(x+pad)*unit}" y="{(y+pad)*unit}" width="{(x2-x+1)*unit}" height="{unit}" fill="{c}"/>')
                x=x2+1
        out.append('</svg>'); return ''.join(out)
    def png(s,scale,path,bg=None):
        im=Image.new('RGBA',(s.w,s.h),(0,0,0,0))
        for (x,y),c in s.p.items():
            im.putpixel((x,y),tuple(int(c[i:i+2],16) for i in (1,3,5))+(255,))
        if bg: 
            b=Image.new('RGBA',im.size,bg); b.alpha_composite(im); im=b
        im=im.resize((s.w*scale,s.h*scale),Image.NEAREST); im.save(path); return im

# ---- simple mark, 16 grid
def mark16(round_corner=True):
    g=G(16,16); g.fill(PLUM)
    disc(g,7.5,7.5,3.3,BUTTER)
    for (x,y) in [(7,7),(8,7),(7,8),(8,8)]: g.p[(x,y)]=LBUTTER
    for y in (7,8):
        g.p[(2,y)]=ROSE; g.p[(1,y)]=PEACH; g.p[(13,y)]=ROSE; g.p[(14,y)]=PEACH
    for (x,y) in [(3,2),(12,3),(2,13),(13,12)]: g.p[(x,y)]=LAV
    if round_corner: g.mask_round(3)
    return g
# ---- detailed mark, 32 grid
def mark32(round_corner=True):
    g=G(32,32); g.fill(PLUM)
    cx=cy=15.5
    # soft sky glow bands (dither)
    for y in range(32):
        for x in range(32):
            d=math.hypot(x-cx,y-cy)
            if 6.2<d<8.2 and (x+y)%2==0: g.p[(x,y)]=DEEP if False else '#4A3C70'
    # dotted 22-degree halo ring
    for y in range(32):
        for x in range(32):
            d=math.hypot(x-cx,y-cy)
            if abs(d-11.2)<0.55 and (x+y)%2==0: g.p[(x,y)]=RING
    disc(g,cx,cy,4.6,BUTTER)
    disc(g,cx,cy,2.2,LBUTTER)
    # sundogs on the ring: 3 wide x 2 tall, red inside -> yellow outside
    for sign in (-1,1):
        for row in (14,15,16,17)[1:3]:
            pass
    for y in (15,16):
        for i,c in enumerate([ROSE,PEACH,BUTTER]):
            g.p[(15-11-1+ (2-i) -1 +1,y)]=None
    g.p={k:v for k,v in g.p.items() if v}
    # left sundog columns 3..5 (outer->inner), right 26..28 (inner->outer)
    for y in (15,16):
        for x,c in zip((3,4,5),(BUTTER,PEACH,ROSE)): g.p[(x,y)]=c
        for x,c in zip((26,27,28),(ROSE,PEACH,BUTTER)): g.p[(x,y)]=c
    # glints above/below sundogs
    for x in (4,27): g.p[(x,14)]=LBUTTER; g.p[(x,17)]=LBUTTER if False else g.p[(x,17)]
    for (x,y) in [(5,4),(25,5),(8,26),(24,25),(14,2),(17,29),(2,9),(29,22)]: g.p[(x,y)]=WHITE
    for (x,y) in [(12,5),(21,27)]: g.p[(x,y)]=LAV
    if round_corner: g.mask_round(6)
    return g

# ---- pixel wordmark
F={
's':['.####','#....','.###.','....#','####.'],
'u':['#...#','#...#','#...#','#...#','.####'],
'n':['####.','#...#','#...#','#...#','#...#'],
'd':['....#','....#','.####','#...#','#...#','#...#','.####'],
'o':['.###.','#...#','#...#','#...#','.###.'],
'g':['.####','#...#','#...#','#...#','.####','....#','.###.'],
}
def wordmark(letter,sun,core,dog):
    # each glyph pixel becomes 2x2 so strokes are 2 thick; height 18 (d ascender 14, g descender)
    W=(23+3+5+3+5)*2; g=G(W,18); x=0
    def put(ch,col,x):
        rows=F[ch]; top=0 if ch=='d' else 2
        for r,row in enumerate(rows):
            for c,v in enumerate(row):
                if v=='#':
                    for dx in (0,1):
                        for dy in (0,1): g.p[((x+c)*2+dx,(top+r)*2+dy)]=col
    for i,ch in enumerate('sund'):
        put(ch,letter,x); x+=5+(1 if i<3 else 3)
    ox=x*2
    disc(g,ox+4.5,2*2+4.5,5.2,sun)
    disc(g,ox+4.5,2*2+4.5,2.4,core)
    for dx in (0,1):
        for dy in (0,1):
            g.p[((x-2)*2+dx,(2+2)*2+dy)]=dog
            g.p[((x+5+1)*2+dx,(2+2)*2+dy)]=dog
    x+=5+3
    put('g',letter,x)
    return g
def lockup(letter,sun,core,dog):
    m=mark32(); w=wordmark(letter,sun,core,dog)
    gap=7; pad=4
    g=G(32+gap+w.w+2*pad, 32+2*pad)
    g.blit(m,pad,pad); g.blit(w,pad+32+gap,pad+(32-18)//2+1)
    return g

files={}
m16=mark16(); m32=mark32()
open(OUT+'favicon.svg','w').write(m16.svg(1,extra=''))
open(OUT+'logo-mark.svg','w').write(m32.svg(1))
open(OUT+'logo-mark-simple.svg','w').write(m16.svg(1))
# png icons
m16.png(1,OUT+'favicon-16.png'); m16.png(2,OUT+'favicon-32.png'); i48=m16.png(3,OUT+'favicon-48.png')
im16=Image.open(OUT+'favicon-16.png'); im32=Image.open(OUT+'favicon-32.png')
im16.save(OUT+'favicon.ico',sizes=[(16,16),(32,32),(48,48)],append_images=[im32,i48])
m32.png(6,OUT+'icon-192.png'); m32.png(16,OUT+'icon-512.png')
full=mark32(False)
pad36=G(36,36); pad36.fill(PLUM); pad36.blit(full,2,2); pad36.png(5,OUT+'apple-touch-icon.png',bg=None)
pad40=G(40,40); pad40.fill(PLUM); pad40.blit(full,4,4)
big=pad40.png(12,'/home/claude/brand/_tmp.png'); mk=Image.new('RGBA',(512,512),(0x3B,0x2F,0x5B,255)); mk.paste(big,(16,16)); mk.save(OUT+'icon-maskable-512.png')
# lockups
for name,args in {'logo-lockup':(PLUM,AMBER,BUTTER,ROSE),'logo-lockup-dark':(CREAM,BUTTER,LBUTTER,ROSE)}.items():
    g=lockup(*args)
    open(OUT+name+'.svg','w').write(g.svg(5))
    g.png(5,OUT+name+'.png')
w=wordmark(PLUM,AMBER,BUTTER,ROSE); open(OUT+'logo-wordmark.svg','w').write(w.svg(5,pad=1))
w2=wordmark(CREAM,BUTTER,LBUTTER,ROSE); open(OUT+'logo-wordmark-dark.svg','w').write(w2.svg(5,pad=1))
# OG image 1200x630: plum sky, big lockup centered at unit 12
og=Image.new('RGBA',(1200,630),(0x3B,0x2F,0x5B,255))
lk=lockup(CREAM,BUTTER,LBUTTER,ROSE); lim=lk.png(8,'/home/claude/brand/_lk.png')
og.alpha_composite(lim,((1200-lim.width)//2,(630-lim.height)//2-10))
import random; random.seed(4)
px=Image.new('RGBA',(1,1),(255,255,255,255))
for _ in range(40):
    x=random.randrange(0,100)*12; y=random.randrange(0,52)*12
    if abs(x-600)<520 and abs(y-315)<130: continue
    og.paste(px.resize((12,12)),(x,y))
og.convert('RGB').save(OUT+'og-image.png')
# manifest + head
manifest={"id":"/","name":"Sundog","short_name":"Sundog","description":"A cozy pixel sky for Gympie and Brisbane.","lang":"en-AU","start_url":"/","scope":"/","display":"standalone","orientation":"portrait","background_color":"#3B2F5B","theme_color":"#3B2F5B","categories":["weather","lifestyle"],"icons":[{"src":"/icon-192.png","sizes":"192x192","type":"image/png","purpose":"any"},{"src":"/icon-512.png","sizes":"512x512","type":"image/png","purpose":"any"},{"src":"/icon-maskable-512.png","sizes":"512x512","type":"image/png","purpose":"maskable"}]}
open(OUT+'manifest.webmanifest','w').write(json.dumps(manifest,indent=2))
open(OUT+'head-snippet.html','w').write('''<link rel="icon" href="/favicon.ico" sizes="48x48">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="manifest" href="/manifest.webmanifest">
<meta name="theme-color" content="#3B2F5B">
<meta name="apple-mobile-web-app-title" content="Sundog">
<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
<meta property="og:title" content="Sundog">
<meta property="og:description" content="A cozy pixel sky for Gympie and Brisbane.">
<meta property="og:image" content="/og-image.png">
''')
# preview sheet
sheet=Image.new('RGBA',(1100,620),(0xFF,0xF6,0xE9,255))
def paste(im,x,y): sheet.alpha_composite(im.convert('RGBA'),(x,y))
paste(Image.open(OUT+'logo-lockup.png').resize((Image.open(OUT+'logo-lockup.png').width*4//5,Image.open(OUT+'logo-lockup.png').height*4//5),Image.NEAREST),30,30)
dk=Image.new('RGBA',(1100,200),(0x3B,0x2F,0x5B,255)); sheet.alpha_composite(dk,(0,200))
ld=Image.open(OUT+'logo-lockup-dark.png'); paste(ld.resize((ld.width*4//5,ld.height*4//5),Image.NEAREST),30,230)
paste(Image.open(OUT+'icon-192.png'),30,430)
paste(Image.open(OUT+'icon-192.png').resize((96,96),Image.NEAREST),250,430)
paste(m16.png(8,'/home/claude/brand/_a.png'),380,430) if False else None
f=Image.open(OUT+'favicon-48.png'); paste(f.resize((144,144),Image.NEAREST),380,430)
for i,s in enumerate((16,32)): 
    paste(Image.open(OUT+f'favicon-{s}.png'),560+i*60,430)
paste(Image.open(OUT+'apple-touch-icon.png'),700,430)
sheet.convert('RGB').save('/home/claude/brand/preview.png')
print('done')
