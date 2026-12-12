"""Deterministic original starter media. No samples, melodies or stock material imported."""
import math, random, struct, wave, pathlib, sys
out=pathlib.Path(sys.argv[1]); out.mkdir(parents=True,exist_ok=True)
rate=24000
tau=math.tau
def writ(name,duration,signal):
    with wave.open(str(out/(name+'--v1.wav')),'wb') as w:
        w.setparams((1,2,rate,0,'NONE','not compressed'))
        w.writeframes(b''.join(struct.pack('<h',int(max(-.97,min(.97,signal(i/rate)))*32767)) for i in range(int(rate*duration))))
def ding(t,f,d):
    if t<0 or t>=d:return 0
    return min(t/.018,1)*min((d-t)/.045,1)*math.exp(-4*t/d)*(math.sin(tau*f*t)+.16*math.sin(tau*f*2*t))
for n,f,d,vol in [('turn-glass',610,.34,.27),('turn-wood',330,.24,.40),('turn-breath',460,.43,.19),('done-rise',530,.55,.28),('beat-marker',250,.17,.46)]:
    writ(n,d,lambda t:vol*ding(t,f,d)+(.08*ding(t-.21,f*1.5,d-.21) if n=='done-rise' else 0))
for n,seed,f in [('room-air',22,63),('machine-hum',93,98)]:
    rng=random.Random(seed);state=[0.]
    def ambience(t):
        state[0]=.985*state[0]+.015*(rng.random()*2-1)
        return min(t/.35,(8-t)/.35,1)*(.20*state[0]+.015*math.sin(tau*f*t))
    writ(n,8,ambience)
for n,f,ratio,period,gain in [('study-warm',131,1.5,10,.075),('focus-neutral',110,1.25,10,.07),('night-pulse',73,1.5,10,.09)]:
    def bed(t):
        env=min(t/.35,(period-t)/.35,1);s=0
        for k,r in enumerate((1,ratio,2,ratio*2)):
            s+=math.sin(tau*f*r*t)*(.58+.36*math.sin(tau*(k+1)*t/period+k))*.68**k
        return gain*env*s
    writ(n,period,bed)
def svg(name,c1,c2,feature):
    content=f'<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1920" viewBox="0 0 1080 1920"><defs><linearGradient id="g" x2="1" y2="1"><stop stop-color="{c1}"/><stop offset="1" stop-color="{c2}"/></linearGradient></defs><rect width="1080" height="1920" fill="url(#g)"/>{feature}</svg>'
    (out/(name+'--v1.svg')).write_text(content)
svg('background-paper','#332e29','#171617','<path d="M90 290h900M90 1570h900" stroke="#947862" opacity=".28"/>')
svg('background-dusk','#0d1633','#352845','<circle cx="850" cy="1560" r="240" fill="#7e6798" opacity=".2"/>')
svg('background-grid','#101e25','#081012','<defs><pattern id="p" width="80" height="80" patternUnits="userSpaceOnUse"><path d="M0 80V0h80" fill="none" stroke="#40c9c6" opacity=".22"/></pattern></defs><rect y="1120" width="1080" height="800" fill="url(#p)"/>')
