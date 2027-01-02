# Higgsfield/Meshy figures -> RIDEFRAME: real size (by height or longest side), feet on the ground, centred, German clip name, 1k JPEG textures.
import bpy, sys, os, json, mathutils
SRC='/mnt/user-data/uploads/Documents/261208_RIDEFRAME_Highlands/figuren'; OUT='/home/user/hw/figuren/glb'
# name: (measure 'h' height | 'l' longest side, metres, clip name, category note)
T={'zauberer':('h',1.85,'Zaubern'),'zauberin':('h',1.72,'Zaubern'),'hexe':('h',1.68,'Gehen'),'schueler':('h',1.62,'Gehen'),'schuelerin':('h',1.58,'Gehen'),
 'wanderer':('h',1.80,'Gehen'),'fischer':('h',1.78,'Stehen'),'dudelsackspieler':('h',1.82,'Stehen'),'lokfuehrer':('h',1.78,'Stehen'),'schaffnerin':('h',1.68,'Stehen'),
 'zwerg':('h',1.30,'Stehen'),'ruestung':('h',1.95,'Gehen'),'troll':('h',3.60,'Gehen'),
 'hochlandrind':('h',1.35,None),'rothirsch':('h',2.05,None),'schaf_blackface':('h',0.95,None),'collie':('h',0.62,None),'einhorn':('h',1.75,None),'kentaur':('h',2.35,None),
 'eule_flug':('l',1.3,None),'schneeeule':('h',0.62,None),'rabe':('l',1.15,None),'drache':('l',15.0,None),'greif':('l',6.5,None)}
names=sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else list(T)
rep={}
for n in names:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=f'{SRC}/{n}.glb')
    for o in [o for o in bpy.context.scene.objects if o.type=='MESH' and o.parent is None and any(x.type=='ARMATURE' for x in bpy.context.scene.objects)]: bpy.data.objects.remove(o)  # the importer's bone display shape (Icosphere)
    sc=bpy.context.scene; sc.frame_set(0); dg=bpy.context.evaluated_depsgraph_get()
    lo=mathutils.Vector((1e9,)*3); hi=-lo
    for o in sc.objects:
        if o.type!='MESH': continue
        e=o.evaluated_get(dg); m=e.to_mesh()
        for v in m.vertices:
            w=e.matrix_world@v.co; lo=mathutils.Vector(map(min,lo,w)); hi=mathutils.Vector(map(max,hi,w))
        e.to_mesh_clear()
    size=hi-lo; how,val,clip=T[n]; k=val/(size.z if how=='h' else max(size))
    roots=[o for o in sc.objects if o.parent is None]
    piv=mathutils.Matrix.Translation((-(lo.x+hi.x)/2*k,-(lo.y+hi.y)/2*k,-lo.z*k))@mathutils.Matrix.Scale(k,4)
    for o in roots: o.matrix_world=piv@o.matrix_world
    acts=list(bpy.data.actions)
    if clip and acts:
        acts[0].name=clip
        for o in sc.objects:
            if o.animation_data and o.animation_data.nla_tracks:
                for t in o.animation_data.nla_tracks:
                    for s in t.strips: s.name=clip
                    t.name=clip
    for im in bpy.data.images:
        if im.size[0]>1024: im.scale(1024,1024)
    bpy.ops.export_scene.gltf(filepath=f'{OUT}/{n}.glb',export_format='GLB',export_image_format='JPEG',export_jpeg_quality=82,export_animations=True,export_apply=False)
    rep[n]=dict(k=round(k,4),size=[round(s*k,2) for s in size],clips=[a.name for a in bpy.data.actions],mb=round(os.path.getsize(f'{OUT}/{n}.glb')/1e6,1))
    print('FIG',n,rep[n],flush=True)
json.dump(rep,open('/home/user/hw/figuren/report.json','w'),indent=1)
