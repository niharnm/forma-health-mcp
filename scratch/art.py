from PIL import Image,ImageDraw,ImageColor
import random,numpy as np, math
random.seed(9)
W,H=1800,960
a=Image.new('RGB',(W,H))
d=ImageDraw.Draw(a)
def color(c):return np.array(ImageColor.getrgb('#'+c))
for i in range(H):
 t=i/H
 d.line((0,i,W,i),tuple((color('ffead7')*(1-t)+color('ffbc80')*t).astype(int)))
d.ellipse((1200,141,1480,421),'#fff8d7')
def tree(x,y,h,c):
 w=h*random.uniform(.095,.18)
 d.line((x,y,x,y-h),c,max(1,int(w*.09)))
 for side in (1,-1):
  for j in range(1,19):
   t=j/21
   l=w*t**.74*side*random.uniform(.6,1.15)
   b=y-h+h*t
   d.polygon([(x,b-.115*h),(x+l,b+.035*h),(x+l*.52,b+.015*h),(x+l*.79,b+.06*h),(x,b+.045*h)],c)
def ridge(points,c,trees=0):
 c='#'+c
 xs=np.arange(W)
 ys=np.interp(xs,[p[0] for p in points],[p[1] for p in points])
 for f in [72,32,16,8,4,2]:
  knots=np.arange(0,W+f,f)
  ys+=np.interp(xs,knots,np.random.default_rng(f+points[0][1]).normal(0,f**.68*.55,len(knots)))
 d.polygon(list(zip(xs,ys))+[(W,H),(0,H)],c)
 if trees:
  for x in range(0,W,max(1,trees//15)):
   tree(x,ys[x]+6,random.uniform(.24,1)*trees,c)
ridge([(0,740),(600,615),(830,490),(910,512),(1080,375),(1170,430),(1300,365),(1390,395),(1570,252),(1800,392)],'f7b07c')
ridge([(0,680),(600,640),(895,553),(1110,456),(1240,490),(1510,367),(1650,414),(1800,310)],'ea9068')
ridge([(0,780),(640,708),(1020,540),(1170,590),(1460,477),(1800,403)],'cb735e',18)
ridge([(0,611),(250,690),(560,720),(870,665),(1140,742),(1510,575),(1800,485)],'965962',28)
ridge([(0,750),(300,755),(690,852),(1000,798),(1390,690),(1800,570)],'594454',55)
ridge([(0,810),(320,865),(700,921),(1120,841),(1500,760),(1800,659)],'313446',101)
ridge([(0,890),(320,957),(760,1005),(1260,912),(1800,778)],'192938',159)
for x,y,h in [(1660,869,427),(1760,820,246),(1590,907,313),(1470,927,242),(132,980,167),(45,940,217),(1360,965,190)]:tree(x,y,h,'#192938')
for x,y,w in [(925,309,39),(1015,230,55),(1090,269,30),(1135,176,23)]:
 d.polygon([(x-w,y-w*.36),(x-w*.31,y-w*.24),(x,y),(x+w*.31,y-w*.37),(x+w,y-w*.55),(x+w*.34,y-w*.24),(x,y+w*.15),(x-w*.34,y-w*.13)],'#593f38')
Image.fromarray(np.clip(np.asarray(a).astype(float)+np.random.default_rng(1).normal(0,4,(H,W,1)),0,255).astype('uint8')).save('public/alpine.webp',quality=91)
