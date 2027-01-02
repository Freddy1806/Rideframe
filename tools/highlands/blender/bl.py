# shared Blender helpers: clean scene, textured materials, mesh helpers, export + preview render
import bpy, bmesh, math, os, sys
from mathutils import Vector, Matrix
sys.path.insert(0,'/home/user/hw/blender'); import texlib
_mats={}
def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True); _mats.clear()
def mat(name, tex=None, color=None, rough=0.7, metal=0.0, emit=None, alpha=None):
    if name in _mats: return _mats[name]
    m=bpy.data.materials.new(name); m.use_nodes=True; nt=m.node_tree; b=nt.nodes['Principled BSDF']
    b.inputs['Roughness'].default_value=rough; b.inputs['Metallic'].default_value=metal
    if color: b.inputs['Base Color'].default_value=(*color,1)
    if tex:
        col,nrm,r=tex; b.inputs['Roughness'].default_value=r
        ti=nt.nodes.new('ShaderNodeTexImage'); ti.image=bpy.data.images.load(col); nt.links.new(ti.outputs['Color'],b.inputs['Base Color'])
        tn=nt.nodes.new('ShaderNodeTexImage'); tn.image=bpy.data.images.load(nrm); tn.image.colorspace_settings.name='Non-Color'
        nm=nt.nodes.new('ShaderNodeNormalMap'); nt.links.new(tn.outputs['Color'],nm.inputs['Color']); nt.links.new(nm.outputs['Normal'],b.inputs['Normal'])
    if emit: b.inputs['Emission Color'].default_value=(*emit,1); b.inputs['Emission Strength'].default_value=3
    if alpha is not None:
        b.inputs['Alpha'].default_value=alpha; m.blend_method='BLEND' if hasattr(m,'blend_method') else None
    _mats[name]=m; return m
def assign(o,m):
    o.data.materials.clear(); o.data.materials.append(m); return o
def box(name,size,loc,m=None,bevel=0.0,rot=(0,0,0)):
    bpy.ops.mesh.primitive_cube_add(size=1,location=loc,rotation=rot); o=bpy.context.object; o.name=name; o.scale=size
    bpy.ops.object.transform_apply(scale=True)
    if bevel: bev(o,bevel)
    if m: assign(o,m)
    return o
def cyl(name,r,depth,loc,m=None,rot=(0,0,0),verts=32,r2=None,cap=True):
    if r2 is None: bpy.ops.mesh.primitive_cylinder_add(vertices=verts,radius=r,depth=depth,location=loc,rotation=rot,end_fill_type='NGON' if cap else 'NOTHING')
    else: bpy.ops.mesh.primitive_cone_add(vertices=verts,radius1=r,radius2=r2,depth=depth,location=loc,rotation=rot)
    o=bpy.context.object; o.name=name
    if m: assign(o,m)
    return o
def sph(name,r,loc,m=None,scale=(1,1,1),seg=24):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=seg,ring_count=seg//2,radius=r,location=loc); o=bpy.context.object; o.name=name; o.scale=scale
    bpy.ops.object.transform_apply(scale=True)
    if m: assign(o,m)
    return o
def bev(o,w,seg=2):
    md=o.modifiers.new('bev','BEVEL'); md.width=w; md.segments=seg; md.limit_method='ANGLE'
    return o
def smooth(o,angle=40):
    for p in o.data.polygons: p.use_smooth=True
    try: o.data.set_sharp_from_angle(angle=math.radians(angle))
    except Exception: pass
    return o
def uvbox(o,scale=1.0):
    """cube-projection UVs in metres (texture repeats every 1/scale m)"""
    bpy.context.view_layer.objects.active=o; o.select_set(True)
    me=o.data; bm=bmesh.new(); bm.from_mesh(me); uv=bm.loops.layers.uv.verify()
    for f in bm.faces:
        n=f.normal; ax=max(range(3),key=lambda i:abs(n[i]))
        for l in f.loops:
            co=o.matrix_world@l.vert.co
            u,v={0:(co.y,co.z),1:(co.x,co.z),2:(co.x,co.y)}[ax]
            l[uv].uv=(u*scale,v*scale)
    bm.to_mesh(me); bm.free(); o.select_set(False); return o
def apply_all():
    for o in bpy.context.scene.objects:
        if o.type=='MESH':
            bpy.context.view_layer.objects.active=o
            for md in list(o.modifiers):
                try: bpy.ops.object.modifier_apply(modifier=md.name)
                except Exception as e: print('mod',o.name,e)
def join(objs,name):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs: o.select_set(True)
    bpy.context.view_layer.objects.active=objs[0]; bpy.ops.object.join(); o=bpy.context.object; o.name=name; return o
def parent(child,par):
    child.parent=par; child.matrix_parent_inverse=par.matrix_world.inverted()
def export(name, anim=False, img='JPEG', **kw):
    """img='AUTO' keeps PNG (needed for alpha cutout/blend textures, JPEG drops alpha)"""
    p=f'/home/user/hw/out/glb/{name}.glb'
    bpy.ops.export_scene.gltf(filepath=p,export_format='GLB',export_apply=True,export_animations=anim,export_image_format=img,export_jpeg_quality=85,export_yup=True,**kw)
    print('EXPORT',p,os.path.getsize(p)//1024,'KB'); return p
def stats():
    tris=0
    for o in bpy.context.scene.objects:
        if o.type=='MESH':
            dg=bpy.context.evaluated_depsgraph_get(); me=o.evaluated_get(dg).to_mesh(); tris+=sum(len(p.vertices)-2 for p in me.polygons)
    print('TRIS',tris); return tris
def preview(name, cam_loc, target, lens=35, size=(1280,720), sun=(50,0,135), samples=24, world=(0.55,0.62,0.72), extra=''):
    sc=bpy.context.scene; sc.render.engine='CYCLES'; sc.cycles.samples=samples; sc.cycles.device='CPU'
    try: sc.cycles.use_denoising=True
    except Exception: pass
    sc.render.resolution_x,sc.render.resolution_y=size; sc.render.film_transparent=False
    w=bpy.data.worlds.new('w'); sc.world=w; w.use_nodes=True; w.node_tree.nodes['Background'].inputs[0].default_value=(*world,1); w.node_tree.nodes['Background'].inputs[1].default_value=0.6
    bpy.ops.object.light_add(type='SUN',rotation=[math.radians(a) for a in sun]); s=bpy.context.object; s.data.energy=4; s.name='_sun'
    bpy.ops.object.camera_add(location=cam_loc); c=bpy.context.object; c.name='_cam'; c.data.lens=lens; c.data.clip_end=5000
    d=Vector(target)-Vector(cam_loc); c.rotation_euler=d.to_track_quat('-Z','Y').to_euler(); sc.camera=c
    p=f'/home/user/hw/out/png/{name}{extra}.png'; sc.render.filepath=p; bpy.ops.render.render(write_still=True)
    bpy.data.objects.remove(c); bpy.data.objects.remove(s); return p

# ---------------------------------------------------------------- additions (highland route)
def mat_alpha(name, tex, clip=True, alpha_mul=1.0, emit=None, rough=None):
    """image-texture material using the PNG's alpha. clip=True -> glTF alphaMode MASK (Math Round node, cutoff 0.5),
    clip=False -> BLEND. Always double sided."""
    if name in _mats: return _mats[name]
    col,nrm,r=tex; m=mat(name+'__tmp',tex); m.name=name; _mats[name]=m; nt=m.node_tree; b=nt.nodes['Principled BSDF']
    if rough is not None: b.inputs['Roughness'].default_value=rough
    ti=[n for n in nt.nodes if n.type=='TEX_IMAGE' and n.image.colorspace_settings.name!='Non-Color'][0]
    src=ti.outputs['Alpha']
    if alpha_mul!=1.0:
        mm=nt.nodes.new('ShaderNodeMath'); mm.operation='MULTIPLY'; mm.inputs[1].default_value=alpha_mul; nt.links.new(src,mm.inputs[0]); src=mm.outputs[0]
    if clip:
        rd=nt.nodes.new('ShaderNodeMath'); rd.operation='ROUND'; nt.links.new(src,rd.inputs[0]); src=rd.outputs[0]
    nt.links.new(src,b.inputs['Alpha'])
    if emit: b.inputs['Emission Color'].default_value=(*emit[0],1); b.inputs['Emission Strength'].default_value=emit[1]
    m.use_backface_culling=False
    try: m.surface_render_method='DITHERED' if clip else 'BLENDED'
    except Exception: pass
    return m
def mesh(name, verts, faces, m=None, smooth_=False):
    me=bpy.data.meshes.new(name); me.from_pydata([tuple(v) for v in verts],[],faces); me.update()
    me.uv_layers.new(name='UVMap')   # same layer name as primitives so join() keeps UVs
    o=bpy.data.objects.new(name,me); bpy.context.scene.collection.objects.link(o)
    if m: assign(o,m)
    if smooth_: smooth(o)
    return o
def loft(name, rings, m=None, closed=True, cap=True, smooth_=True, uv=None):
    """rings: list of lists of 3D points (same count). Builds quads between consecutive rings.
    uv: optional (u_scale_per_ring_index, v_per_ring) -> sets UV u=i/len(ring)*us, v=cumulative length*vs"""
    nr=len(rings); k=len(rings[0]); verts=[p for r in rings for p in r]; faces=[]
    kk=k if closed else k-1
    for j in range(nr-1):
        for i in range(kk):
            a=j*k+i; b=j*k+(i+1)%k; faces.append((a,b,b+k,a+k))
    if cap and closed: faces.append(tuple(range(k))[::-1]); faces.append(tuple(range((nr-1)*k,nr*k)))
    o=mesh(name,verts,faces,m,smooth_)
    if uv:
        us,vs=uv; me=o.data; L=me.uv_layers[0]
        cum=[0.0]
        for j in range(1,nr):
            c0=sum((Vector(p) for p in rings[j-1]),Vector())/k; c1=sum((Vector(p) for p in rings[j]),Vector())/k; cum.append(cum[-1]+(c1-c0).length)
        for p in me.polygons:
            for li in p.loop_indices:
                vi=me.loops[li].vertex_index; j,i=divmod(vi,k)
                u=i/k
                if p.index< (nr-1)*kk and not closed: pass
                # fix wrap seam
                if closed and i==0 and any(me.loops[l2].vertex_index%k==k-1 for l2 in p.loop_indices): u=1.0
                L.data[li].uv=(u*us,cum[j]*vs)
    return o
def glbinfo(path):
    """triangles, KB, animation names and material alpha modes straight from the GLB file"""
    import json,struct
    b=open(path,'rb').read(); ln=struct.unpack('<I',b[12:16])[0]; j=json.loads(b[20:20+ln])
    tris=0
    for msh in j.get('meshes',[]):
        for pr in msh['primitives']:
            if 'indices' in pr: tris+=j['accessors'][pr['indices']]['count']//3
            else: tris+=j['accessors'][pr['attributes']['POSITION']]['count']//3
    # count mesh instances: nodes referencing meshes
    inst={}
    for nd in j.get('nodes',[]):
        if 'mesh' in nd: inst[nd['mesh']]=inst.get(nd['mesh'],0)+1
    tri_inst=0
    for mi,msh in enumerate(j.get('meshes',[])):
        t=sum((j['accessors'][pr['indices']]['count']//3) for pr in msh['primitives'] if 'indices' in pr); tri_inst+=t*inst.get(mi,1)
    anims=[a.get('name') for a in j.get('animations',[])]
    modes={m_['name']:m_.get('alphaMode','OPAQUE') for m_ in j.get('materials',[])}
    r={'tris':tri_inst,'kb':len(b)//1024,'anims':anims,'alpha':{k:v for k,v in modes.items() if v!='OPAQUE'},'meshes':[n.get('name') for n in j.get('nodes',[])][:40]}
    print('GLBINFO',r); return r
def bbox():
    """world bounding box of all mesh objects -> (min, max, size)"""
    mn=Vector((1e9,)*3); mx=Vector((-1e9,)*3)
    for o in bpy.context.scene.objects:
        if o.type!='MESH': continue
        for c in o.bound_box:
            w=o.matrix_world@Vector(c); mn=Vector(map(min,mn,w)); mx=Vector(map(max,mx,w))
    return mn,mx,mx-mn
def ground_plane(z=0.0,size=200,tex=None,name='_ground'):
    """temporary preview ground (delete before export or create after export)"""
    bpy.ops.mesh.primitive_plane_add(size=size,location=(0,0,z)); o=bpy.context.object; o.name=name
    if tex: assign(o,tex); uvbox(o,0.25)
    return o
def manifest_add(file, category, size, anim=(), note=''):
    import json
    p='/home/user/hw/out/glb/manifest_add.json'
    try: arr=json.load(open(p))
    except Exception: arr=[]
    arr=[e for e in arr if e['file']!=file]
    arr.append({'file':file,'category':category,'size':[round(float(v),2) for v in size],'anim':list(anim),'note':note})
    open(p,'w').write('[\n'+',\n'.join(json.dumps(e,ensure_ascii=False) for e in arr)+'\n]\n'); return arr
def jpg(tex, col=True, nrm=True, q=88):
    """convert a texlib (col,nrm,rough) triple to JPEG files, so export(img='AUTO') keeps them as JPEG
    (use for opaque textures in models that need AUTO because of alpha PNGs)"""
    from PIL import Image as _I
    c,n,r=tex
    def cv(p):
        o=p[:-4]+'.jpg'; _I.open(p).convert('RGB').save(o,quality=q); return o
    return (cv(c) if col else c, cv(n) if nrm else n, r)
