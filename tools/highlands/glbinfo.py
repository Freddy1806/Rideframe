# GLB facts for the manifest: bounding box (all nodes, real transforms), triangles, named nodes, animation clips.
#   python3 tools/highlands/glbinfo.py file.glb [...]   -> JSON lines
import sys, json, struct
import numpy as np

def quat_mat(q):
    x, y, z, w = q
    return np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
                     [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
                     [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]])
def node_mat(nd):
    if 'matrix' in nd: return np.array(nd['matrix'], float).reshape(4, 4).T
    M = np.eye(4); s = np.array(nd.get('scale', [1, 1, 1])); R = quat_mat(nd.get('rotation', [0, 0, 0, 1]))
    M[:3, :3] = R * s; M[:3, 3] = nd.get('translation', [0, 0, 0]); return M

def info(path):
    b = open(path, 'rb').read(); n = struct.unpack_from('<I', b, 12)[0]; J = json.loads(b[20:20 + n])
    acc = J.get('accessors', []); lo = np.full(3, 1e9); hi = np.full(3, -1e9); tris = 0; names = []
    def walk(i, M):
        nonlocal lo, hi, tris
        nd = J['nodes'][i]; M = M @ node_mat(nd)
        if nd.get('name'): names.append(nd['name'])
        if 'mesh' in nd:
            for p in J['meshes'][nd['mesh']]['primitives']:
                a = acc[p['attributes']['POSITION']]
                if 'min' in a:
                    mn, mx = np.array(a['min']), np.array(a['max'])
                    for cx in (mn[0], mx[0]):
                        for cy in (mn[1], mx[1]):
                            for cz in (mn[2], mx[2]):
                                v = M @ np.array([cx, cy, cz, 1]); lo = np.minimum(lo, v[:3]); hi = np.maximum(hi, v[:3])
                tris += (acc[p['indices']]['count'] if 'indices' in p else a['count']) // 3
        for c in nd.get('children', []): walk(c, M)
    sc = J.get('scenes', [{}])[J.get('scene', 0)]
    for r in sc.get('nodes', []): walk(r, np.eye(4))
    return {'file': path.split('/')[-1], 'min': [round(float(v), 2) for v in lo], 'max': [round(float(v), 2) for v in hi], 'tris': int(tris),
            'kb': len(b) // 1024, 'clips': [a.get('name', '') for a in J.get('animations', [])],
            'nodes': [x for x in names if x.startswith(('wheel', 'bogie', 'smoke', 'rotor', 'arm', 'wasser', 'gischt', 'tender', 'tor', 'gate', 'lod', 'fenster', 'glow'))][:40]}

if __name__ == '__main__':
    for p in sys.argv[1:]: print(json.dumps(info(p)))
