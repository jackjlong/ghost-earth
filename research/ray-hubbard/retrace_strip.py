"""Recreate the 2018 survey for Tract 14, Dallas resolution 19-1097, pages 5 to 9."""
from math import radians, sin, cos, dist, asin
from pyproj import Transformer
from shapely.geometry import Polygon
import json
from pathlib import Path

origin = (2578038.22,7009365.17)
points = [origin]
def dms(d,m,s):
    return radians(d + m/60 + s/3600)
def move(start, bearing, length):
    return (start[0]+length*sin(bearing),start[1]+length*cos(bearing))
b=dms(59,51,4)
points.append(move(origin,b,645.39))
print('NE',points[-1])
a=points[-1]
radius=4633.66
angle=2*asin(437.14/(2*radius))
for i in range(1,49):
    theta=angle*i/48
    points.append(move(a,dms(76,20,20)+(angle-theta)/2,2*radius*sin(theta/2)))
for bearing,length in [(b,-364.55),(dms(52,43,34),-201.56),(b,-500),(-dms(30,8,56),149.06)]:
    points.append(move(points[-1],bearing,length))
print("closure ft",dist(origin,points[-1]))
points[-1]=origin
p=Polygon(points)
print('square feet',p.area, p.area/43560, 'acres')
assert p.is_valid and dist(points[1],(2578596.30,7009689.31))<0.05 and abs(p.area-119567)<10
tx=Transformer.from_crs(6584,4326,always_xy=True)
def wgs(x,y):
    return [round(a,7) for a in tx.transform(x/1.000146135,y/1.000146135)]
c=wgs(p.centroid.x,p.centroid.y)
print(c)
feature={'type':'Feature','properties':{'title':'I-30 Tract 14, surveyed 2018','source':'https://citysecretary2.dallascityhall.com/resolutions/2019/08-14-19/19-1097.pdf#page=5','center':c,'acres':2.745,'note':'A later road strip within lands conveyed to Dallas in 1960 by J. D. and Elizabeth L. Carney, and Buck and Hattie Frank. The strip does not establish individual holdings, homes or occupancy.','records':['Rockwall County Deed Records 62:312, 30 December 1960','Rockwall County Deed Records 62:323, 31 December 1960'],'map':'Dallas Water Utilities 612 D-1 sheet 159, 610 R-1, S-4 through S-7'},'geometry':{'type':'Polygon','coordinates':[[wgs(*v) for v in reversed(points)]]}}
Path(__file__).with_name('strip.geojson').write_text(json.dumps(feature,indent=2)+'\n')
