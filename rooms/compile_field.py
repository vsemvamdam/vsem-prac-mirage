"""Build the non-solid world controls for a map with a field catalog."""
import argparse, math, json, shutil, subprocess, sys
from pathlib import Path
from build_room import entity, box
ROOT=Path(__file__).resolve().parents[1]
def compile_field(sdk,m,output):
    cfg=json.loads((ROOT/'hub-data'/f'{m}.field.json').read_text('utf8'))
    alias='vsem_field_art_'+m
    content=sdk/'content/csgo_addons'/alias
    game=sdk/'game/csgo_addons'/alias
    game.mkdir(parents=True,exist_ok=True)
    shutil.copytree(ROOT/'rooms/content/materials',content/'materials',dirs_exist_ok=True)
    nodes=[];node=100
    def add(name,props,pos=(0,0,0),angles=(0,0,0),children=()):
        nonlocal node
        node+=1;nodes.append(entity('field/'+name,node,dict(props,targetname='vf_'+name),pos,angles,children))
    def text(name,size,color,rot=0):
        add(name,dict(classname='point_worldtext',message=' ',enabled=0,font_name='Arial',font_size=42,
            world_units_per_pixel=size/42,color=color,justify_horizontal=1,justify_vertical=1,reorient_mode=rot,fullbright=1))
    def brush(name,pieces):
        nonlocal node
        meshes=[]
        for i,(a,b,mat) in enumerate(pieces):
            node+=1;meshes.append(box('field/'+name+'/'+str(i),node,a,b,mat))
        add(name,dict(classname='func_brush',Solidity=1,StartDisabled=1,disableshadows=1),children=meshes)
    # Player-facing side is local -Y. Neither the panel nor the reticle blocks bullets.
    pieces=[((-57,0,-38),(57,1.3,39),'rail'),((-57,-.2,38),(57,0,39),'mint')]
    for z in (19,7,-5,-17):pieces.append(((-54,-.3,z-5.3),(54,0,z+5.3),'inset'))
    for name in ('prev','next','random','help','repeat'):
        i=('prev','next','random','help','repeat').index(name)
        pieces.append(((-54+i*22,-.3,-35),(-34+i*22,0,-24.5),'panel'))
    brush('board',pieces);text('title',4.25,'175 255 219 255')
    grid=pieces[:2]+pieces[-5:]
    for i in range(20):
        x=-43.2+(i%5)*21.6;z=19-(i//5)*12
        grid.append(((x-9.8,-.3,z-5.3),(x+9.8,0,z+5.3),'inset'))
        text('pad'+str(i),4.25,'235 252 244 255')
    brush('grid',grid)
    for i in range(4):text('row'+str(i),4.2,'241 250 246 255')
    for i in range(5):text('key'+str(i),3.55,'217 235 226 255')
    for i,rad in enumerate((.5,1.3,3.8,9.5,23)):
        pieces=[]
        for a,b,mat in [(1,.19,'inset'),(.85,.103,'sight')]:
            for sign in (-1,1):
                lo,hi=sorted((sign*rad*.22,sign*rad*a))
                depth=-.045*rad if mat=='sight' else 0
                pieces.extend([((lo,depth,-b*rad),(hi,depth+.03*rad,b*rad),mat),((-b*rad,depth,lo),(b*rad,depth+.03*rad,hi),mat)])
        brush('aim'+str(i),pieces)
    cards=json.loads((ROOT/'data'/f'{m}.json').read_text('utf8'))['lineups']
    extra=ROOT/'hub-data'/f'{m}.extra.json'
    if extra.exists():cards+=json.loads(extra.read_text('utf8'))['lineups']
    cards+=json.loads((ROOT/'hub-data'/f'{m}.pro.json').read_text('utf8'))
    match_file=ROOT/'hub-data'/f'{m}.match.json'
    if match_file.exists():cards+=json.loads(match_file.read_text('utf8'))
    guides=ROOT/'hub-data'/f'{m}.guides.json'
    if guides.exists():cards+=json.loads(guides.read_text('utf8'))
    sites=[]
    for c in cards:
        if not any(math.dist(tuple(c['pos'].values()),site)<2 for site in sites):sites.append(tuple(c['pos'].values()))
    for i in range(len(sites)):
        # Three open-sided fins make the throw origin visible from every approach.
        brush('spot'+str(i),[((-6,-6,0),(6,-4,.8),'mint'),((-6,4,0),(6,6,.8),'mint'),
              ((-6,-4,0),(-4,4,.8),'mint'),((4,-4,0),(6,4,.8),'mint'),
              ((-2,-2,9),(2,2,29),'beacon'),((-7,-3,30),(7,3,35),'beacon'),
              ((-4,-3,35),(4,3,40),'beacon'),((-2.8,-2.8,42),(2.8,2.8,47.6),'mint')])
    for i in range(len(cfg['stations'])):text('station'+str(i),4,'255 184 103 255',1)
    for i in range(7):text('stride'+str(i),2.8,'99 239 170 255',1)
    text('release',4,'253 181 93 255',1);text('origin',3.5,'100 255 175 255',1)
    if any(c.get('sightline') for c in cards):
        text('peek',3.5,'100 255 175 255',1)
        text('opponent',3.5,'253 181 93 255',1)
    template=(ROOT/'rooms/content/maps/vsem_hub_room.vmap').read_text('utf-8-sig')
    at=template.index('"children" "element_array"',template.index('"world" "CMapWorld"'))
    start=template.index('[',at);end=start+1;depth=1;quoted=False
    while depth:
        ch=template[end]
        if ch=='"':quoted=not quoted
        if not quoted:depth+=(ch=='[')-(ch==']')
        end+=1
    f=content/'maps/vsem_field.vmap';f.parent.mkdir(parents=True,exist_ok=True)
    f.write_text(template[:start]+'[\n'+',\n'.join(nodes)+'\n]'+template[end:],'utf8')
    compiler=sdk/'game/bin/win64/resourcecompiler.exe'
    output.mkdir(parents=True,exist_ok=True)
    for step,resource in [('materials',content/'materials/vsem_hub/*.vmat'),('field',f)]:
        args=[compiler,'-game',sdk/'game/csgo','-addon',alias,'-i',resource,'-f','-nop4']
        if step=='field':args+=['-nolightmap','-novis']
        proc=subprocess.run(args,capture_output=True,creationflags=subprocess.CREATE_NO_WINDOW,timeout=180)
        (output/(step+'.log')).write_bytes(proc.stdout+proc.stderr)
        if proc.returncode or b'RESOURCE COMPILE ERROR' in proc.stdout:raise RuntimeError(f'Check {output}/{step}.log')
    return {f.relative_to(game).as_posix():f.read_bytes() for d in ('maps','materials') for f in (game/d).rglob('*') if f.is_file() and (f.suffix=='.vpk' or d=='materials')}
if __name__=='__main__':
    p=argparse.ArgumentParser()
    for key in ('sdk','map','out'):p.add_argument('--'+key,required=True)
    a=p.parse_args();out=Path(a.out)
    for name,data in compile_field(Path(a.sdk),a.map,out).items():
        dest=out/name;dest.parent.mkdir(exist_ok=True,parents=True);dest.write_bytes(data)
