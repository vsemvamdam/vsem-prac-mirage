"""Generate original Hammer geometry, signage and materials for the detachable Mirage hub."""
import argparse
import json
from pathlib import Path
import struct
from uuid import NAMESPACE_URL, uuid5


ROOT=Path(__file__).resolve().parent
CENTER=(1248,896,1024)
PALETTE={"floor":(48,55,60),"rail":(32,38,42),"panel":(65,73,79),"inset":(22,26,30),
         "amber":(237,111,34),"white":(209,215,209),"mint":(109,185,164)}
STATIONS=[
    ("utility","UTILITY",(-160,151),(-160,101),0),
    ("prefire","PREFIRE",(0,151),(0,101),1),
    ("aim","AIM",(160,151),(160,101),2),
    ("sense","SENSE",(238,24),(189,24),3),
    ("stats","STATS",(-238,24),(-189,24),4),
    ("programs","PROGRAMS",(238,-95),(189,-95),5),
]


def val(v):
    if isinstance(v,(tuple,list)):return " ".join(val(x) for x in v)
    if isinstance(v,float):return f"{v:.5f}".rstrip("0").rstrip(".") or "0"
    return str(v)


def prop(k,t,v):return f'"{k}" "{t}" "{val(v)}"'
def arr(k,t,values):return f'"{k}" "{t}_array" ['+",".join('"'+val(v)+'"' for v in values)+']'
def uuid(key):return str(uuid5(NAMESPACE_URL,"https://vsem-prac.local/hub/room/"+key))
def block(k,t,parts):return f'"{k}" "{t}" {{'+"\n".join(parts)+'}' if k else f'"{t}" {{'+"\n".join(parts)+'}'
def ident(key):return prop("id","elementid",uuid(key))
def els(k,entries):return f'"{k}" "element_array" ['+",\n".join(entries)+']'
def world(p):return [round(a+b,4) for a,b in zip(CENTER,p)]


def streams(name,key,count,defs):
    stream=[]
    for sem,kind,values,flags in defs:
        stream.append(block(None,"CDmePolygonMeshDataStream",[
            ident(key+"/"+name+"/"+sem),prop("name","string",sem+":0"),prop("standardAttributeName","string",sem),
            prop("semanticName","string",sem),prop("semanticIndex","int",0),prop("vertexBufferLocation","int",0),
            prop("dataStateFlags","int",flags),prop("subdivisionBinding","element",""),arr("data",kind,values)]))
    return block(name,"CDmePolygonMeshDataArray",[ident(key+"/"+name),prop("size","int",count),els("streams",stream)])


def box(key,node,a,b,material):
    x,y,z=a;xx,yy,zz=b
    pts=[(x,y,z),(xx,y,z),(xx,yy,z),(x,yy,z),(x,y,zz),(xx,y,zz),(xx,yy,zz),(x,yy,zz)]
    faces=[(0,3,2,1),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)]
    normals=[(0,0,-1),(0,0,1),(0,-1,0),(1,0,0),(0,1,0),(-1,0,0)]
    half=[(f[i],f[(i+1)%4]) for f in faces for i in range(4)]
    pair={p:i for i,p in enumerate(half)}
    undirected={p:i for i,p in enumerate(dict.fromkeys(tuple(sorted(e)) for e in half))}
    uv=[];tangents=[];axisu=[];axisv=[]
    for (sx,sy,sz) in normals:
        u=(0,1,0) if sx else (1,0,0)
        v=(0,1,0) if sz else (0,0,1)
        axisu.append((*u,0));axisv.append((*v,0))
        face=faces[len(axisu)-1]
        for i in range(4):
            p=pts[face[(i+1)%4]]
            uv.append((sum(a*b for a,b in zip(u,p))/64,sum(a*b for a,b in zip(v,p))/64))
            tangents.append((*u,1))
    topology={"vertexEdgeIndices":[next(i for i,(a,_) in enumerate(half) if a==n) for n in range(8)],
              "vertexDataIndices":range(8),"edgeVertexIndices":[b for a,b in half],"edgeOppositeIndices":[pair[(b,a)] for a,b in half],
              "edgeNextIndices":[i//4*4+(i+1)%4 for i in range(24)],"edgeFaceIndices":[i//4 for i in range(24)],
              "edgeDataIndices":[undirected[tuple(sorted(e))] for e in half],"edgeVertexDataIndices":range(24),
              "faceEdgeIndices":range(0,24,4),"faceDataIndices":range(6)}
    mesh=[ident(key+"/poly"),prop("name","string","meshData"),*(arr(k,"int",v) for k,v in topology.items()),
          arr("materials","string",["materials/vsem_hub/"+material+".vmat"]),
          streams("vertexData",key,8,[("position","vector3",pts,3)]),
          streams("faceVertexData",key,24,[("texcoord","vector2",uv,1),("normal","vector3",[n for n in normals for _ in range(4)],1),("tangent","vector4",tangents,1)]),
          streams("edgeData",key,12,[("flags","int",[0]*12,3)]),
          streams("faceData",key,6,[("textureScale","vector2",[(.25,.25)]*6,0),("textureAxisU","vector4",axisu,0),
                ("textureAxisV","vector4",axisv,0),("materialindex","int",[0]*6,8),("flags","int",[0]*6,3),("lightmapScaleBias","int",[0]*6,1)]),
          block("subdivisionData","CDmePolygonMeshSubdivisionData",[ident(key+"/sub"),arr("subdivisionLevels","int",[0]*24),els("streams",[])])]
    return block(None,"CMapMesh",[ident(key),prop("nodeID","int",node),els("children",[]),prop("physicsType","string","default"),
          prop("tintColor","color",(255,255,255,255)),prop("renderAmt","int",255),prop("bakelighting","bool",0),prop("smoothingAngle","float",0),
          block("meshData","CDmePolygonMesh",mesh),prop("origin","vector3",(0,0,0)),prop("angles","qangle",(0,0,0)),prop("scales","vector3",(1,1,1))])


def entity(key,node,props,origin,angles=(0,0,0),children=(),connections=()):
    return block(None,"CMapEntity",[ident(key),prop("nodeID","int",node),els("children",children),els("connectionsData",connections),
        block("entity_properties","EditGameClassProps",[ident(key+"/props"),*(prop(k,"string",v) for k,v in props.items())]),
        prop("origin","vector3",origin),prop("angles","qangle",angles),prop("scales","vector3",(1,1,1)),prop("editorOnly","bool",0)])


def materials(output):
    directory=output/"materials/vsem_hub";directory.mkdir(parents=True,exist_ok=True)
    for name,(r,g,b) in PALETTE.items():
        pixels=[]
        for y in range(32):
            for x in range(32):
                offset=0 if name in ("amber","white","mint") else ((x*17+y*37+x*y*3)%5)-2
                pixels.extend(max(0,min(255,c+offset)) for c in (b,g,r))
        (directory/(name+".tga")).write_bytes(struct.pack("<BBBHHBHHHHBB",0,0,2,0,0,0,0,0,32,32,24,32)+bytes(pixels))
        mat='Layer0\n{\n shader "csgo_unlitgeneric.vfx"\n TextureColor "materials/vsem_hub/'+name+'.tga"\n g_vColorTint "[1 1 1 0]"\n}\n'
        (directory/(name+".vmat")).write_text(mat,"utf8")


def build(wrapper,output):
    texts=[];items=[];node=10
    def solid(key,a,b,mat):
        nonlocal node
        node+=1;items.append(box(key,node,world(a),world(b),mat))
    def word(key,text,at,angle,size,color,units=.17):
        nonlocal node
        node+=1
        texts.append(entity(key,node,{"classname":"point_worldtext","targetname":"hub_label_"+key,"message":text,"enabled":"1","font_name":"Arial Black",
                "font_size":size,"world_units_per_px":units,"color":(*PALETTE[color],255),"justify_horizontal":"1","justify_vertical":"1","reorient_mode":"1","fullbright":"1"},world(at),angle))
    solid("floor",(-270,-200,-16),(270,215,0),"floor")
    for label,a,b in [
        ("north",(-270,205,0),(270,215,143)),("west",(-270,-200,0),(-260,215,125)),
        ("east",(260,-200,0),(270,215,125)),("south",(-270,-200,0),(270,-190,110))]:
        solid("wall_"+label,a,b,"rail")
    for xx in (-246,246):
        solid("guide"+str(xx),(xx-1,-181,.05),(xx+1,180,.28),"amber")
    for xx in (-169,-85,85,169):
        solid("floor_grid_"+str(xx),(xx-1,-180,.02),(xx+1,180,.15),"panel")
    for yy in (-144,-72,0,72,144):
        solid("floor_seam_"+str(yy),(-248,yy-.7,.05),(248,yy+.7,.16),"panel")
    for i,yy in enumerate((-98,-91,-84)):
        solid("entry_mark_"+str(i),(-10+2*i,yy,.08),(10-2*i,yy+2,.25),"white")
    solid("header_keyline",(-242,202,120),(242,205,122),"amber")
    word("hall","VSEM  /  TRAINING HUB",(0,201,108),(0,0,90),65,"white",.3)
    for tag,label,(x,y),(px,py),num in STATIONS:
        # Stations face the aisle. Local u runs to the reader's right, v toward the wall.
        if py<y and px==x:u=(1,0);v=(0,1);angle=(0,0,90)
        elif px<x:u=(0,-1);v=(1,0);angle=(0,-90,90)
        else:u=(0,1);v=(-1,0);angle=(0,90,90)
        def pt(a,b,h):return (x+u[0]*a+v[0]*b,y+u[1]*a+v[1]*b,h)
        def part(k,a,b,mat):
            corners=[pt(x0,y0,z0) for x0 in (a[0],b[0]) for y0 in (a[1],b[1]) for z0 in (a[2],b[2])]
            solid(tag+"_"+k,[min(v[i] for v in corners) for i in range(3)],[max(v[i] for v in corners) for i in range(3)],mat)
        part("plinth",(-26,-8,0),(26,16,10),"rail")
        part("face",(-25,0,10),(25,13,74),"panel")
        part("frame",(-22,-1,37),(22,0,71),"inset")
        part("cap",(-25,-2,73),(25,14,76),"amber" if num<3 else "mint")
        for i in range(num+1):part("meter"+str(i),(-16+6*i,-1.5,19),(-13+6*i,-.1,28),"amber")
        glyphs=[
            [(-8,1,8,3),(-5,4,5,6),(-2,7,2,10)],
            [(-8,1,-6,10),(6,1,8,10),(-6,8,6,10)],
            [(-8,4,-2,6),(2,4,8,6),(-1,0,1,3),(-1,7,1,10)],
            [(-8,2,-1,4),(-4,5,3,7),(0,8,7,10)],
            [(-8,1,-5,4),(-2,1,1,7),(4,1,7,10)],
            [(-8,1,6,3),(-8,5,4,7),(-8,9,8,11)],
        ]
        for j,(gx,gy,hx,hy) in enumerate(glyphs[num]):
            part("glyph"+str(j),(gx,-1.55,31+gy),(hx,-1.15,31+hy),"amber" if num<3 else "mint")
        word(tag,label,pt(0,-2.5,56),angle,48,"white",.22)
        part("floor_marker",(-22,-27,.15),(22,-24,.36),"amber" if num<3 else "mint")
    # func_brush stays in the entity lump loaded by spawn_group_load.
    shell=entity("room-shell",3,{"classname":"func_brush","targetname":"vsem_hub_shell","Solidity":"2","StartDisabled":"0","rendercolor":"255 255 255"},(0,0,0),children=items)
    source=wrapper.read_text("utf-8-sig")
    at=source.index('"children" "element_array"',source.index('"world" "CMapWorld"'))
    start=source.index("[",at);depth=1;end=start+1
    while depth:
        depth+=(source[end]=="[")-(source[end]=="]");end+=1
    source=source[:start]+"[\n"+",\n".join([shell,*texts])+"\n]"+source[end:]
    maps=output/"maps";maps.mkdir(parents=True,exist_ok=True)
    (maps/"vsem_hub_room.vmap").write_text(source,"utf8")
    materials(output)
    info={"start":[*world((0,-132,1)),0,90],"radius":440,
          "stations":[{"screen":k,"pos":world((*p,1)),"radius":39} for k,l,c,p,i in STATIONS]}
    (output.parent/"mirage.json").write_text(json.dumps(info,indent=2)+"\n","utf8")


if __name__=="__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--wrapper",required=True,type=Path);parser.add_argument("--out",type=Path,required=True)
    args=parser.parse_args();build(args.wrapper,args.out)
