"""Six-second decorative loops. Original ANAMECHI diagrams, no measured-data claims."""
from PIL import Image, ImageDraw
import math,subprocess
from pathlib import Path
W,H,S=640,420,2
OUT=Path('public/media/systems');OUT.mkdir(parents=True,exist_ok=True)
P={'navy':'#221975','indigo':'#2C21A2','teal':'#00B3B0','green':'#5BA858','orange':'#E8622A','pale':'#EBF3FE','line':'#C5D3EC','white':'#FFFFFF'}
def frame(kind,t):
 im=Image.new('RGB',(W*S,H*S),P['pale']);d=ImageDraw.Draw(im)
 def line(pts,fill='line',width=3):d.line([(int(x*S),int(y*S)) for x,y in pts],fill=P.get(fill,fill),width=width*S,joint='curve')
 def box(b,fill='white',outline='line',r=14):d.rounded_rectangle(tuple(int(v*S) for v in b),radius=r*S,fill=P.get(fill,fill),outline=P.get(outline,outline),width=2*S)
 def dot(x,y,r=7,c='teal'):d.ellipse(((x-r)*S,(y-r)*S,(x+r)*S,(y+r)*S),fill=P[c])
 def person(x,y,c='indigo'):
  dot(x,y-8,8,c);d.arc(((x-15)*S,(y+1)*S,(x+15)*S,(y+26)*S),180,360,fill=P[c],width=3*S)
 def check(x,y,c='green'):line([(x-8,y),(x-2,y+7),(x+11,y-9)],c,4)
 # Spacious framing, subtle architectural guide lines.
 for x in range(0,W,40):line([(x,0),(x,H)],'#E0E9F8',1)
 for y in range(0,H,40):line([(0,y),(W,y)],'#E0E9F8',1)
 if kind=='lead-generation':
  for x in [130,320,510]:
   box((x-34,45,x+34,110));person(x,74)
   line([(x,115),(x,145),(320,197)],'line',3)
  d.polygon([(230*S,159*S),(410*S,159*S),(350*S,224*S),(350*S,255*S),(290*S,270*S),(290*S,224*S)],fill=P['white'],outline=P['indigo'],width=3*S)
  for i,x in enumerate([130,320,510]):
   u=(t/3+i/3)%1;dot(x+(320-x)*u,120+75*u,6,['teal','orange','green'][i])
  box((286,294,354,355),'white','teal');person(320,320,'teal')
  line([(320,270),(320,288)],'teal',3)
 elif kind=='sales':
  for i,x in enumerate([100,265,430]):
   box((x,55,x+110,299));line([(x+20,79),(x+73,79)],['teal','orange','green'][i],5)
   for j in range(2):
    y=109+j*75;box((x+14,y,x+96,y+54),'white','line',8);line([(x+27,y+19),(x+75,y+19)],'line',3);line([(x+27,y+33),(x+58,y+33)],'line',3)
  u=(t/6)%1;x=119+330*u;y=211-65*math.sin(math.pi*u);box((x,y,x+82,y+52),'indigo','indigo',8);check(x+41,y+26,'white')
  line([(143,335),(480,335)],'line',3)
  for i,x in enumerate([155,320,485]):dot(x,335,8,['teal','orange','green'][i])
 elif kind=='delivery':
  box((183,43,457,340),'white','line',18);box((268,32,372,65),'indigo','indigo',9)
  for i in range(3):
   y=110+i*75;box((211,y-16,243,y+16),'pale','line',8)
   if ((t/6)%1)*3 > i:check(227,y)
   line([(264,y-5),(410,y-5)],'line',4);line([(264,y+12),(365,y+12)],'line',3)
  dot(459,316,30,'teal');check(459,316,'white')
 elif kind=='retention':
  cx,cy,r=320,192,113
  d.ellipse(((cx-r)*S,(cy-r)*S,(cx+r)*S,(cy+r)*S),outline=P['line'],width=4*S)
  for i,a in enumerate([-math.pi/2,math.pi/6,5*math.pi/6]):
   x=cx+r*math.cos(a);y=cy+r*math.sin(a);box((x-32,y-32,x+32,y+32),'white','line',18);person(x,y-2,['indigo','teal','green'][i])
  a=t/6*2*math.pi-math.pi/2;dot(cx+r*math.cos(a),cy+r*math.sin(a),10,'orange')
  # Heart: the relationship stays central as clients return.
  d.ellipse((293*S,173*S,322*S,202*S),fill=P['green']);d.ellipse((318*S,173*S,347*S,202*S),fill=P['green']);d.polygon([(293*S,189*S),(347*S,189*S),(320*S,219*S)],fill=P['green'])
 return im.resize((W,H),Image.Resampling.LANCZOS)
for kind in ['lead-generation','sales','delivery','retention']:
 p=subprocess.Popen(['ffmpeg','-loglevel','error','-y','-f','rawvideo','-pix_fmt','rgb24','-s',f'{W}x{H}','-r','24','-i','-','-an','-c:v','libx264','-crf','23','-preset','fast','-pix_fmt','yuv420p','-movflags','+faststart',str(OUT/(kind+'.mp4'))],stdin=subprocess.PIPE)
 for i in range(144):p.stdin.write(frame(kind,i/24).tobytes())
 p.stdin.close();assert p.wait()==0
 frame(kind,3).save(OUT/(kind+'.jpg'),quality=88)
 print(kind, (OUT/(kind+'.mp4')).stat().st_size,flush=True)
contact=Image.new('RGB',(W*2,H*2))
for i,k in enumerate(['lead-generation','sales','delivery','retention']):contact.paste(frame(k,3),((i%2)*W,(i//2)*H))
contact.save('review-preview/system-motion/contact-sheet.jpg')
