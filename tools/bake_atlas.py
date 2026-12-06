"""FBX + UDIM EXR-текстуры -> один GLB с атласом (WebP). Запуск: blender -b -P bake_atlas.py"""
import bpy, re, os, math, glob
import numpy as np

FBX = r"C:/Users/msama/Downloads/GPU_5090.fbx"
TEX = r"C:/Users/msama/AppData/Local/Temp/claude/s/634650956665/scratchpad/tex_raw"
OUT = r"C:/Users/msama/el_web/img/models/rtx5090.glb"
GRID = 8                 # 8x8 слотов
SLOT_BC = 512            # базовый цвет: атлас 4096
SLOT_DATA = 256          # нормали/шероховатость/металл: атлас 2048
PAD = 0.006

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.fbx(filepath=FBX)
for n in ['gpu_light']:
    o = bpy.data.objects.get(n)
    if o:
        for c in list(o.children_recursive): bpy.data.objects.remove(c)
        bpy.data.objects.remove(o)
g = bpy.data.objects['GPU']; g.rotation_euler = (0, 0, 0); g.location = (0, 0, 0)
bpy.context.view_layer.update()

# упрощение + применение модификаторов
ratios = {'Board_Mesh': 0.03, 'Board_Mesh_2': 0.03, 'Case': 0.25, 'Cooler': 0.25, 'BackPlate': 0.25, 'InputBox': 0.12,
          'PinsUSB': 0.08, 'USBS': 0.12, 'PlasticUSB': 0.25, 'Board_PinsInput': 0.2, 'Screws': 0.35}
meshes = [o for o in bpy.data.objects if o.type == 'MESH']
for o in meshes:
    r = ratios.get(o.name, 0.5 if len(o.data.polygons) > 5000 else 1)
    if r < 1:
        m = o.modifiers.new('dec', 'DECIMATE'); m.ratio = r; m.use_collapse_triangulate = True
    bpy.context.view_layer.objects.active = o
    for m in list(o.modifiers):
        with bpy.context.temp_override(object=o, active_object=o):
            bpy.ops.object.modifier_apply(modifier=m.name)

# карта: тайл -> файлы
files = {}
for f in os.listdir(TEX):
    m = re.match(r'(.*)_(BaseColor|Metalness|Roughness|Normal)\.(\d+)\.exr$', f)
    if m: files.setdefault(int(m.group(3)), {})[m.group(2)] = os.path.join(TEX, f)

# какие тайлы реально используются гранями
used = set()
for o in meshes:
    uv = o.data.uv_layers.active
    if not uv: continue
    a = np.zeros(len(o.data.loops) * 2, np.float32); uv.data.foreach_get('uv', a); a = a.reshape(-1, 2)
    for p in o.data.polygons:
        c = a[p.loop_start:p.loop_start + p.loop_total].mean(0)
        used.add(1001 + int(math.floor(c[0])) + 10 * int(math.floor(c[1])))
tiles = sorted(t for t in used if t in files)
missing = sorted(t for t in used if t not in files)
print("TILES", len(tiles), tiles, "MISSING", missing)
assert len(tiles) <= GRID * GRID
slot = {t: i for i, t in enumerate(tiles)}

# переразметка UV в атлас
for o in meshes:
    uv = o.data.uv_layers.active
    if not uv: continue
    a = np.zeros(len(o.data.loops) * 2, np.float32); uv.data.foreach_get('uv', a); a = a.reshape(-1, 2)
    for p in o.data.polygons:
        sl = slice(p.loop_start, p.loop_start + p.loop_total)
        c = a[sl].mean(0); tu, tv = math.floor(c[0]), math.floor(c[1])
        t = 1001 + tu + 10 * tv
        i = slot.get(t, 0)
        sx, sy = i % GRID, i // GRID
        loc = np.clip(a[sl] - [tu, tv], 0, 1) * (1 - 2 * PAD) + PAD
        a[sl] = (loc + [sx, sy]) / GRID
    uv.data.foreach_set('uv', a.ravel())

def load(path, size):
    im = bpy.data.images.load(path); im.colorspace_settings.name = 'Non-Color'
    im.scale(size, size)
    px = np.empty(size * size * 4, np.float32); im.pixels.foreach_get(px)
    bpy.data.images.remove(im)
    return px.reshape(size, size, 4)

def lin2srgb(x):
    x = np.clip(x, 0, 1)
    return np.where(x <= 0.0031308, x * 12.92, 1.055 * np.power(x, 1 / 2.4) - 0.055)

S1, S2 = GRID * SLOT_BC, GRID * SLOT_DATA
bc = np.zeros((S1, S1, 4), np.float32); bc[..., 3] = 1
orm = np.zeros((S2, S2, 4), np.float32); orm[..., 0] = 1; orm[..., 1] = 0.5; orm[..., 3] = 1
nrm = np.zeros((S2, S2, 4), np.float32); nrm[..., :] = (0.5, 0.5, 1, 1)
for t, i in slot.items():
    sx, sy = i % GRID, i // GRID
    f = files[t]
    if 'BaseColor' in f:
        p = load(f['BaseColor'], SLOT_BC); bc[sy*SLOT_BC:(sy+1)*SLOT_BC, sx*SLOT_BC:(sx+1)*SLOT_BC, :3] = lin2srgb(p[..., :3])
    ys, xs = slice(sy*SLOT_DATA, (sy+1)*SLOT_DATA), slice(sx*SLOT_DATA, (sx+1)*SLOT_DATA)
    if 'Roughness' in f: orm[ys, xs, 1] = np.clip(load(f['Roughness'], SLOT_DATA)[..., 0], 0, 1)
    if 'Metalness' in f: orm[ys, xs, 2] = np.clip(load(f['Metalness'], SLOT_DATA)[..., 0], 0, 1)
    if 'Normal' in f: nrm[ys, xs, :3] = np.clip(load(f['Normal'], SLOT_DATA)[..., :3], 0, 1)
    print("tile", t, "ok", list(f))

def make(name, arr, color):
    im = bpy.data.images.new(name, arr.shape[1], arr.shape[0], alpha=False, float_buffer=False)
    im.colorspace_settings.name = 'sRGB' if color else 'Non-Color'
    im.pixels.foreach_set(arr.ravel()); im.pack()
    return im
I_bc, I_orm, I_n = make('gpu_basecolor', bc, True), make('gpu_orm', orm, False), make('gpu_normal', nrm, False)

mat = bpy.data.materials.new('gpu_atlas'); mat.use_nodes = True
nt = mat.node_tree; b = nt.nodes['Principled BSDF']
t1 = nt.nodes.new('ShaderNodeTexImage'); t1.image = I_bc
t2 = nt.nodes.new('ShaderNodeTexImage'); t2.image = I_orm
t3 = nt.nodes.new('ShaderNodeTexImage'); t3.image = I_n
sep = nt.nodes.new('ShaderNodeSeparateColor'); nm = nt.nodes.new('ShaderNodeNormalMap')
nt.links.new(t1.outputs['Color'], b.inputs['Base Color'])
nt.links.new(t2.outputs['Color'], sep.inputs['Color'])
nt.links.new(sep.outputs['Green'], b.inputs['Roughness'])
nt.links.new(sep.outputs['Blue'], b.inputs['Metallic'])
nt.links.new(t3.outputs['Color'], nm.inputs['Color'])
nt.links.new(nm.outputs['Normal'], b.inputs['Normal'])
for o in meshes:
    o.data.materials.clear(); o.data.materials.append(mat)

bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', export_apply=True,
    export_image_format='WEBP', export_image_quality=82,
    export_draco_mesh_compression_enable=True, export_draco_mesh_compression_level=7,
    export_draco_position_quantization=14, export_draco_normal_quantization=10, export_draco_texcoord_quantization=14,
    export_lights=False, export_cameras=False)
print("EXPORTED", os.path.getsize(OUT))
