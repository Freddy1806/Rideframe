# own helpers for the routes B/C models: bl.py / texlib.py with this stream's output dirs (glb/, png/, tex/ under routes_bc)
import sys, os, json, math
sys.path.insert(0, '/home/user/hw/blender')
import bl, texlib
from bl import *
OUT = '/home/user/hw/out/routes_bc'
texlib.OUT = OUT + '/tex'
def export(name, anim=False, img='JPEG', **kw):
    p = f'{OUT}/glb/{name}.glb'
    bpy.ops.export_scene.gltf(filepath=p, export_format='GLB', export_apply=True, export_animations=anim, export_image_format=img, export_jpeg_quality=85, export_yup=True, **kw)
    print('EXPORT', p, os.path.getsize(p) // 1024, 'KB'); return p
def preview(name, cam_loc, target, lens=35, size=(1280, 720), sun=(50, 0, 135), samples=24, world=(0.55, 0.62, 0.72), extra=''):
    sc = bpy.context.scene; sc.render.engine = 'CYCLES'; sc.cycles.samples = samples; sc.cycles.device = 'CPU'
    try: sc.cycles.use_denoising = True
    except Exception: pass
    sc.render.resolution_x, sc.render.resolution_y = size
    w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (*world, 1); w.node_tree.nodes['Background'].inputs[1].default_value = 0.6
    bpy.ops.object.light_add(type='SUN', rotation=[math.radians(a) for a in sun]); s = bpy.context.object; s.data.energy = 4; s.name = '_sun'
    bpy.ops.object.camera_add(location=cam_loc); c = bpy.context.object; c.name = '_cam'; c.data.lens = lens; c.data.clip_end = 5000
    d = Vector(target) - Vector(cam_loc); c.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler(); sc.camera = c
    p = f'{OUT}/png/{name}{extra}.png'; sc.render.filepath = p; bpy.ops.render.render(write_still=True)
    bpy.data.objects.remove(c); bpy.data.objects.remove(s); return p
def manifest_add(file, category, size, anim=(), note='', variant_of=None):
    p = f'{OUT}/glb/manifest_add.json'
    try: arr = json.load(open(p))
    except Exception: arr = []
    arr = [e for e in arr if e['file'] != file]
    e = {'file': file, 'category': category, 'size': [round(float(v), 2) for v in size], 'anim': list(anim), 'note': note}
    if variant_of: e['variant_of'] = variant_of
    arr.append(e)
    open(p, 'w').write('[\n' + ',\n'.join(json.dumps(x, ensure_ascii=False) for x in arr) + '\n]\n'); return arr
