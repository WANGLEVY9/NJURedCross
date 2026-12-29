"""气候哨兵 · 天文台观测桌. Rebuild with Blender 4.5 LTS in background mode.
blender -b --factory-startup -noaudio --python-exit-code 1 --python scripts/climate-table-model.py
The reviewer may edit nodes in the .blend file. The web viewer uses the same named GLB nodes.
"""
from pathlib import Path
from math import pi, sin, cos, sqrt, radians, atan2, hypot
import bpy
import numpy as np
from mathutils import Vector

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'test-results/climate/model'
ART = ROOT / 'public/assets/climate'
RUNTIME = ART / 'preview'
OUT.mkdir(parents=True, exist_ok=True)
RUNTIME.mkdir(exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.context.preferences.filepaths.save_version = 0
scene = bpy.context.scene
scene.unit_settings.system = 'METRIC'
TAU = pi * 2


def collection(title):
    obj = bpy.data.collections.new(title)
    scene.collection.children.link(obj)
    return obj


base = collection('01 · 观测台与黄铜镶边')
textile = collection('02 · 深青毡面与风玫瑰')
seating = collection('03 · 天文台座标')
instruments = collection('04 · 社区韧性表与天气牌')
studio = collection('05 · 摄影棚（仅用于出图）')


def srgb(hexcolor):
    a = bytes.fromhex(hexcolor)
    return tuple((x / 255.0 / 12.92 if x <= 10 else ((x / 255.0 + .055) / 1.055) ** 2.4) for x in a) + (1.0,)


def swatch(name, image):
    """Pack original, deterministic woven and figured timber colour fields."""
    height, width = image.shape[:2]
    data = bpy.data.images.new(name, width, height, alpha=False, float_buffer=False)
    data.colorspace_settings.name = 'sRGB'
    rgba = np.ones((height, width, 4), dtype=np.float32)
    # Byte images expose their sRGB samples directly in Blender.
    rgba[:, :, :3] = np.clip(image / 255, 0, 1)
    data.pixels.foreach_set(rgba.ravel())
    data.update()
    data.filepath_raw = str(OUT / (name + '.jpg'))
    data.file_format = 'JPEG'
    data.save()
    data.pack()
    return data


def cloth_image():
    y, x = np.mgrid[-1:1:1024j, -1:1:1536j]
    r = (np.abs(x) ** 2.55 + np.abs(y) ** 2.55) ** (1 / 2.55)
    warp = np.sin(x * pi * 336 + y * 4) * np.cos(y * pi * 245 + x * 5)
    cloud = np.cos(x * 11 + y * 3) * np.sin(y * 7 - x * 13)
    light = 1.05 - .24 * r ** 4 - .22 * np.clip((r - .89) * 10, 0, 1)
    light += .025 * cloud + warp * .062 + np.random.default_rng(91).normal(0, .058, x.shape)
    light += .085 * np.cos(x * 2 + y * 3) - .04 * np.cos(y * 2 - x * 4)
    rgb = light[:, :, None] * np.array([10., 65., 71.])
    # Very fine isobars at the sides of the mat. The centre remains readable.
    pressure = np.hypot(1.32 * x - .34, y) * 7 + np.sin(4 * x + 4 * y) + np.cos(5 * x - 2 * y)
    stroke = np.clip(1 - np.abs(np.sin(pressure * pi)) * 12, 0, 1) * .14 * np.clip(r * 2, 0, 1)
    rgb += stroke[:, :, None] * np.array([114, 120, 109])
    return swatch('Woven_Teal', rgb)


def timber_image():
    y, x = np.mgrid[0:1:512j, 0:1:1024j]
    rng = np.random.default_rng(27)
    grain = (y * 67 + 1.6 * np.sin(x * 2 * pi + y * 7) + .45 * np.cos(x * 8 * pi + y * 16)
             + .3 * np.sin(x * 12 * pi + y * 56) + .6 * np.sin(x * 4 * pi + y * 32))
    f = .9 + .15 * np.cos(grain * .75) + .088 * np.cos(grain * TAU)
    f += .065 * np.sin(grain * 16) + rng.normal(0, .048, x.shape)
    f += .19 * (np.sin(grain * 2 + 5) ** 18)
    return swatch('Walnut_Burl', f[:, :, None] * np.array([92., 48., 26.]))


def material(name, color, rough=.48, metal=0, image=None):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    shader = mat.node_tree.nodes.get('Principled BSDF')
    shader.inputs['Base Color'].default_value = srgb(color)
    shader.inputs['Metallic'].default_value = metal
    shader.inputs['Roughness'].default_value = rough
    mat.diffuse_color = srgb(color)
    if image:
        texture = mat.node_tree.nodes.new('ShaderNodeTexImage')
        texture.image = image
        texture.location = (-480, 210)
        mat.node_tree.links.new(texture.outputs['Color'], shader.inputs['Base Color'])
    return mat


wood = material('Walnut', '774126', .37, 0, timber_image())
fabric = material('Felt', '125C62', .945, 0, cloth_image())
gold = material('Polished brass', 'EDB967', .245, .86)
satin = material('Satin brass', 'CA8A42', .36, .77)
patina = material('Antique bronze', '6D4025', .44, .69)
dark = material('Blued steel', '122C35', .315, .52)
lacquer = material('Teal enamel', '14747C', .26, .27)
ivory = material('Porcelain', 'FAE7BF', .32, .09)
ink = material('Dial ink', '172733', .68)
red = material('Vermilion', 'CD2F13', .29, .22)
blue = material('Objective lens', '4BDEF4', .145, .56)
foil = material('Inlaid ochre', 'A5986C', .63, .36)
thread = material('Sewn compass', '427778', .88)
paper = material('Card stock', 'D6B981', .6)
source = bpy.data.images.load(str(ART / 'thunderstorm.png'))
source.pack()
weather = material('Weather', 'FFFFFF', .89, 0, source)
for mat in (fabric, weather):
    mat.node_tree.nodes['Principled BSDF'].inputs['Specular IOR Level'].default_value=.13
floor_mat = material('Backdrop', '0C1D27', .72)


def ellipse(t, a, b, p):
    x, y = cos(t), sin(t)
    s = (abs(x)**p + abs(y)**p) ** (-1 / p)
    return x * a * s, y * b * s


def circle_xy(a, r, cx=0, cy=0):
    return cx + cos(a) * r, cy + sin(a) * r


def normal_xy(a):
    return cos(a), sin(a)


class Builder:
    """Small mesh writer. Profiles include the fillets, material breaks and UV seams."""
    def __init__(self):
        self.verts, self.faces, self.slots = [], [], []
        self.indices, self.smooth, self.uv = [], [], []

    def vertex(self, coord):
        self.verts.append(coord)
        return len(self.verts)-1

    def face(self, indices, mat, smooth=False, uv=None):
        if mat not in self.slots:
            self.slots.append(mat)
        self.faces.append(tuple(indices))
        self.indices.append(self.slots.index(mat))
        self.smooth.append(smooth)
        if uv is None and mat in (wood, fabric, weather):
            uv = [(.5 + self.verts[i][0] * .5, .5 + self.verts[i][1] * .7) for i in indices]
        self.uv.append(uv)

    def poly(self, pts, mat, uv=None):
        self.face([self.vertex(pt) for pt in pts], mat, False, uv)

    def loft(self, profile, n=48, p=2., origin=(0, 0, 0), cap=True, smooth=True):
        # Profile rows are (rx,ry,z,material of strip below). First material is the bottom.
        ox, oy, oz = origin
        rows = []
        for rx, ry, z, mat in profile:
            rows.append([self.vertex((ox+x, oy+y, oz+z)) for x, y in
                         (ellipse(TAU * i / n, rx, ry, p) for i in range(n))])
        if cap:
            self.face(rows[0][::-1], profile[0][-1])
        for row, (lo, hi) in enumerate(zip(rows, rows[1:])):
            rx, ry, z, _ = profile[row]
            rx2, ry2, z2, mat = profile[row+1]
            if mat is None:
                continue
            for i in range(n):
                j = (i+1) % n
                uv = None
                if mat == wood:
                    u, v = 3 * i / n, 3 * (i+1) / n
                    a = (z + rx * .57) * 4.3
                    b = (z2 + rx2 * .57) * 4.3
                    uv = [(u, a), (v, a), (v, b), (u, b)]
                self.face((lo[i], lo[j], hi[j], hi[i]), mat, smooth and abs(z-z2) > 1e-7, uv)
        if cap:
            self.face(rows[-1], profile[-1][-1])

    def turn(self, profile, n=48, origin=(0, 0, 0), cap=True):
        self.loft([(r, r, z, m) for r, z, m in profile], n, origin=origin, cap=cap)

    def band(self, rx, ry, w, z, mat, n=144, p=2.55):
        self.loft([(rx, ry, z, mat), (rx-w, ry-w, z, mat)], n=n, p=p, cap=False)

    def disc(self, x, y, r, z, mat, n=40):
        self.poly([(*circle_xy(i*TAU/n, r, x, y), z) for i in range(n)], mat)

    def stroke(self, x1, y1, x2, y2, width, z, mat, d=0):
        a = atan2(y2-y1, x2-x1)
        self.box(((x1+x2)/2, (y1+y2)/2, z - d*.5), hypot(y2-y1, x2-x1), width, d, a, mat)

    def box(self, center, w, h, d, a, mat):
        x, y, z = center
        c, s = cos(a), sin(a)
        corners = [(x + c*j - s*k, y+s*j+c*k) for j, k in
                   [(-w/2, -h/2), (w/2, -h/2), (w/2, h/2), (-w/2, h/2)]]
        top = [self.vertex((u, v, z+d/2)) for u, v in corners]
        self.face(top, mat)
        if not d:
            return
        bottom = [self.vertex((u, v, z-d/2)) for u, v in corners]
        self.face(bottom[::-1], mat)
        for i in range(4):
            self.face([bottom[i-1], bottom[i], top[i], top[i-1]], mat)

    def rod(self, a, b, r, mat, n=12, tip=None):
        p, q = Vector(a), Vector(b)
        z = (q-p).normalized()
        x = z.orthogonal().normalized()
        y = z.cross(x)
        normals = [cos(TAU*j/n)*x + sin(TAU*j/n)*y for j in range(n)]
        bottom = [self.vertex(tuple(p + r*v)) for v in normals]
        top = [self.vertex(tuple(q + (tip if tip is not None else r)*v)) for v in normals]
        self.face(bottom[::-1], mat)
        self.face(top, mat)
        for j in range(n):
            self.face((bottom[j-1], bottom[j], top[j], top[j-1]), mat, True)

    def finish(self, name, col, loc=(0, 0, 0), parent=None, tilt=0):
        m = bpy.data.meshes.new(name)
        m.from_pydata(self.verts, [], self.faces)
        for mat in self.slots:
            m.materials.append(mat)
        m.polygons.foreach_set('material_index', self.indices)
        m.polygons.foreach_set('use_smooth', self.smooth)
        if any(self.uv):
            layer = m.uv_layers.new(name='UVMap')
            uv = [v for face, coords in zip(self.faces, self.uv) for pt in (coords or [(0., 0.)]*len(face)) for v in pt]
            layer.data.foreach_set('uv', uv)
        m.update()
        assert not m.validate(verbose=True), name
        o = bpy.data.objects.new(name, m)
        col.objects.link(o)
        o.parent = parent
        o.location = loc
        o.rotation_euler.x = radians(tilt)
        return o


def group(name, col, position=(0,0,0), parent=None, tilt=0):
    obj = bpy.data.objects.new(name, None)
    col.objects.link(obj)
    obj.parent = parent
    obj.location = position
    obj.rotation_euler.x = radians(tilt)
    obj.empty_display_size = .03
    return obj


def rosette(m, cx, cy, r, z, a, b, count=16):
    for j in range(count):
        phi = TAU * j / count
        tip = circle_xy(phi, r*(1.0 if j%4 == 0 else .75 if j%2 == 0 else .46), cx, cy)
        side1 = circle_xy(phi-pi/count, r*.23, cx, cy)
        side2 = circle_xy(phi+pi/count, r*.23, cx, cy)
        m.poly([(cx, cy, z), (*side1, z), (*tip, z)], a)
        m.poly([(cx, cy, z), (*tip, z), (*side2, z)], b)

def build_table():
    station = group('Station', base)
    # One continuous returned edge. Paired highlight and shadow beads make the profile readable at a grazing angle.
    m = Builder()
    m.loft([
        (.852, .562, -.112, wood), (.890, .600, -.112, wood), (.907, .617, -.108, patina),
        (.916, .626, -.101, satin), (.920, .630, -.095, gold), (.922, .632, -.090, patina),
        (.934, .644, -.081, wood), (.945, .655, -.077, wood), (.959, .669, -.075, wood),
        (.968, .678, -.070, patina), (.971, .681, -.066, gold), (.970, .680, -.061, satin),
        (.962, .672, -.057, patina), (.959, .669, -.050, wood), (.960, .670, -.032, wood),
        (.969, .679, -.025, wood), (.980, .690, -.025, patina), (.985, .695, -.023, gold),
        (.984, .694, -.019, satin), (.991, .701, -.017, wood), (.998, .708, -.011, wood),
        (1., .710, -.005, wood), (.999, .709, .004, wood), (.995, .705, .009, wood),
        (.990, .700, .014, satin), (.984, .694, .0165, gold), (.979, .689, .0165, gold),
        (.976, .686, .015, patina), (.968, .678, .0185, wood), (.962, .672, .019, wood),
        (.945, .655, .018, wood), (.941, .651, .016, wood), (.938, .648, .014, patina),
        (.933, .643, .016, gold), (.926, .636, .016, satin), (.921, .631, .013, gold),
        (.918, .628, .010, patina), (.917, .627, .007, dark), (.910, .620, -.003, dark)
    ], 176, 2.55)
    m.finish('Rim', base, parent=station)
    top = Builder()
    top.loft([(.910, .620, -.006, dark), (.920, .630, -.001, dark), (.920, .630, 0, fabric)], 176, 2.55)
    top.finish('Mat', textile, parent=station)
    m = Builder()
    for rx, width, mat in [(.901, .0035, foil), (.893, .0012, foil), (.862, .0014, thread)]:
        m.band(rx, rx-.29, width, .00032, mat, n=176)
    for i in range(192):
        t = i*TAU/192
        x, y = ellipse(t, .888, .598, 2.55)
        nx, ny = np.sign(x)*abs(x/.888)**1.55/.888, np.sign(y)*abs(y/.598)**1.55/.598
        a = atan2(ny, nx)
        w, h = ((.004, .025) if i%8==0 else (.0024, .016) if i%4==0 else (.0015, .009))
        m.stroke(x, y, x-h*cos(a), y-h*sin(a), w, .00042, foil)
        if i%8 == 0:
            m.disc(x-.032*cos(a), y-.032*sin(a), .0036, .00043, foil, 8)
    m.finish('Graduations', textile, parent=station)
    m = Builder()
    for rx, width in [(.364, .0016), (.354, .003), (.271, .002), (.246, .0012), (.179, .003)]:
        m.band(rx, rx, width, .00037, thread, n=96, p=2)
    for i in range(96):
        a = TAU*i/96
        m.stroke(*circle_xy(a, .31 if i%4==0 else .333), *circle_xy(a, .347),
                 .003 if i%4==0 else .0016, .00041, thread)
    rosette(m, 0, 0, .400, .00053, thread, foil)
    m.finish('CompassRose', textile)

    m = Builder()
    for i in range(16):
        t = TAU*i/16
        x, y = ellipse(t, .958, .668, 2.55)
        ax, ay = np.sign(x)*abs(x/.958)**1.55/.958, np.sign(y)*abs(y/.668)**1.55/.668
        a = atan2(ay, ax)
        # Engraved screws set into an oval metal escutcheon rather than painted rivet dots.
        m.loft([(.015, .015, .017, patina), (.016, .016, .019, satin),
                (.014, .014, .021, gold), (.0125, .0125, .022, satin)], 16, 2.55, (x,y,0))
        m.turn([(.008, .022, patina), (.007, .0234, gold), (.0054, .024, gold)], 12, (x,y,0))
        m.box((x, y, .0241), .010, .00145, 0, a+.3, patina)
        for sign in [-1,1]:
            dx, dy = -sin(a)*sign, cos(a)*sign
            nx, ny = cos(a), sin(a)
            m.poly([(x+.020*dx, y+.020*dy, .0197),
                    (x+.030*dx+.006*nx*sign, y+.030*dy+.006*ny*sign, .0197),
                    (x+.059*dx, y+.059*dy, .0197),
                    (x+.030*dx-.006*nx*sign, y+.030*dy-.006*ny*sign, .0197)], gold)
        # Narrow metal corner straps with a second row of fixings on the underside.
        bx, by = ellipse(t, .961, .671, 2.55)
        m.box((bx, by, -.042), .014, .031, .036, a, satin)
        for z in [-.050, -.033]:
            m.rod((bx+nx*.0065, by+ny*.0065,z), (bx+nx*.009, by+ny*.009,z), .0038, gold, 8, .0023)
    m.finish('Hardware', base, parent=station)

    leg = Builder()
    leg.turn([
        (.054, -.213, dark), (.060, -.209, dark), (.061, -.204, satin), (.058, -.200, gold),
        (.053, -.198, patina), (.046, -.195, wood), (.040, -.189, wood), (.037, -.178, wood),
        (.040, -.171, wood), (.047, -.166, gold), (.047, -.162, gold), (.044, -.159, patina),
        (.053, -.153, wood), (.063, -.141, wood), (.066, -.133, wood), (.066, -.128, wood),
        (.070, -.126, patina), (.072, -.121, gold), (.071, -.117, satin), (.078, -.114, wood),
        (.079, -.109, wood)], 32)
    foot = leg.finish('Foot01', base, parent=station)
    for j in range(6):
        f = foot if j==0 else foot.copy()
        f.name = 'Foot%02d' % (j+1)
        if j:
            base.objects.link(f)
        f.location = (*ellipse(pi/2 + j*TAU/6, .738, .461, 2.55), 0)
    return station


def build_observatory():
    m = Builder()
    m.turn([
        (.049, .0008, dark), (.056, .002, dark), (.058, .004, patina),
        (.058, .007, gold), (.055, .009, satin), (.054, .011, dark),
        (.054, .015, lacquer), (.051, .018, dark), (.047, .020, gold),
        (.042, .020, satin), (.036, .024, ivory),
        (.035, .027, dark), (.035, .047, lacquer), (.037, .050, gold),
        (.042, .051, satin), (.043, .054, gold), (.041, .058, dark)
    ], 36)
    for k in range(12):
        t = k*TAU/12
        m.box((*circle_xy(t, .035), .037), .0034, .0033, .021, t, gold)
        m.box((*circle_xy(t+pi/12, .0346), .038), .0012, .009, .014, t+pi/12, dark)
    # Two genuinely separated shell halves with an open meridian slit and an optical tube.
    gap, rad, equator = .0076, .039, .058
    for sign in [-1, 1]:
        rows=[]
        for i in range(9):
            t = (pi/2 - .016)*i/8
            radius = rad * cos(t)
            x = gap + .80*rad*sin(t)
            rows.append([m.vertex((sign*x, -radius*cos(k*pi/16), equator+radius*sin(k*pi/16))) for k in range(17)])
        for i, (a,b) in enumerate(zip(rows, rows[1:])):
            for j in range(16):
                face = (a[j], b[j], b[j+1], a[j+1])
                m.face(face if sign==1 else face[::-1], gold if i==0 else ivory, True)
        m.face(rows[0][::-1] if sign==1 else rows[0], satin)
    m.turn([(.031*cos(i*pi/14), .057+.031*sin(i*pi/14), dark) for i in range(7)], 20)
    for j in range(-1, 2):
        ang = j*pi/6
        for s in (-1,1):
            arc = [(s*(gap+.025*cos(i*pi/16)), .037*sin(i*pi/16)*sin(ang),
                    equator+.037*sin(i*pi/16)*cos(ang)) for i in range(1,9)]
            # The zenith rib also ties the guides of the opening together.
            for a,b in zip(arc,arc[1:]):
                m.rod(a,b,.0011,gold,5)
    def barrel(t):
        return (0, -.87*t, .071 + .49*t)
    m.rod(barrel(.000), barrel(.049), .00675, dark, 12)
    m.rod(barrel(.036), barrel(.040), .0076, satin, 12)
    m.rod(barrel(.048), barrel(.060), .0097, gold, 16, .011)
    m.rod(barrel(.060), barrel(.0606), .0088, dark, 16)
    m.rod(barrel(.0606), barrel(.0614), .0068, blue, 16)
    obj = m.finish('Seat01', seating)
    for i in range(8):
        seat = obj if i==0 else obj.copy()
        if i:
            seating.objects.link(seat)
        seat.name = 'Seat%02d' % (i+1)
        a = pi/2 - TAU*i/8
        seat.location = (*ellipse(a, .755, .472, 2.55), .00065)
        seat.rotation_euler.z = .28*cos(a)

def number(builder, n, pos, scale, z, mat):
    # Use Blender's built-in vector typeface for the five engraved indices.
    curve = bpy.data.curves.new('Index', 'FONT')
    curve.body = str(n)
    curve.align_x = 'CENTER'
    curve.align_y = 'CENTER'
    curve.size = 1
    curve.resolution_u = 4
    obj = bpy.data.objects.new('Index', curve)
    instruments.objects.link(obj)
    graph = bpy.context.evaluated_depsgraph_get()
    src = bpy.data.meshes.new_from_object(obj.evaluated_get(graph))
    idx = [builder.vertex((pos[0]+v.co.x*scale, pos[1]+v.co.y*scale, z)) for v in src.vertices]
    for face in src.polygons:
        builder.face([idx[i] for i in face.vertices], mat)
    bpy.data.objects.remove(obj, do_unlink=True)
    bpy.data.meshes.remove(src)
    bpy.data.curves.remove(curve)


def build_dial():
    root = group('Dial', instruments, (.181, .022, 0))
    origin = group('Tilt', instruments, (0, 0, .071), root, 28)
    m = Builder()
    m.loft([(.136, .083, .0008, dark), (.143, .087, .006, satin), (.139, .083, .011, gold),
            (.133, .080, .013, dark), (.125, .072, .024, lacquer),
            (.116, .069, .026, satin)], n=40, p=3.4, origin=(0,.012,0))
    for x in [-.079, .079]:
        m.rod((x, .059, .024), (x, .059, .079), .009, satin)
        m.rod((x, .059, .024), (x, .059, .030), .014, gold)
    m.finish('Pedestal', instruments, parent=root)
    m = Builder()
    m.turn([
        (.106, -.026, dark), (.119, -.024, patina), (.126, -.017, gold),
        (.128, -.012, satin), (.128, -.008, patina), (.127, .003, satin),
        (.129, .005, gold), (.129, .010, gold), (.127, .014, satin),
        (.125, .016, gold), (.120, .017, gold), (.119, .016, patina),
        (.117, .017, gold), (.114, .017, satin), (.112, .015, patina),
        (.110, .011, dark), (.109, .007, ivory)
    ], 72)
    for radius, width, mat in [(.104, .0016, satin), (.099, .001, ink), (.056, .001, satin),
                               (.053, .0006, satin), (.042, .0009, satin)]:
        m.band(radius, radius, width, .0073, mat, n=64, p=2)
    for i in range(41):
        a = radians(212 - i * 6.1)
        col = red if i < 9 else ink if i < 31 else lacquer
        m.stroke(*circle_xy(a, .079 if i%10==0 else .086 if i%5==0 else .090),
                 *circle_xy(a, .098), .0032 if i%10==0 else .00165, .0076, col)
        if i%10==0:
            number(m, i//10, circle_xy(a,.067), .031, .0077, col)
    for a in [radians(240), radians(-60)]:
        x, y = circle_xy(a,.075)
        m.disc(x,y,.0054,.008,satin,16)
        m.stroke(x-.002,y-.002,x+.002,y+.002,.0013,.0084,ink)
    rosette(m,0,0,.048,.00775,foil,satin,8)
    # Fine barometer symbol with a small graduated mercury column below the pin.
    for x, h in [(-.017,.005),(-.009,.013),(0,.019),(.009,.013),(.017,.005)]:
        m.box((x,-.076+h/2,.008),.004,h,0,0,ink)
    m.finish('Barometer', instruments, parent=origin)
    m=Builder()
    m.poly([(-.004,-.029,.0112),(.004,-.029,.0112),(.005,.013,.0112),(0,.094,.0112),(-.005,.013,.0112)],red)
    m.disc(0,-.030,.0087,.0114,ink,20)
    m.turn([(.012,.0115,satin), (.011,.014,gold), (.008,.016,gold), (.004,.017,patina)],24)
    needle=m.finish('Needle',instruments,parent=origin)
    needle.rotation_euler.z = radians(122-61*3)


def rounded(w,h,r,steps=6):
    for i in range(4):
        a = i*pi/2
        mx, my = (w/2 - r) * (1 if i in (0,3) else -1), (h/2 - r) * (1 if i in (0,1) else -1)
        for j in range(steps):
            yield circle_xy(a+j*pi/(2*(steps-1)), r, mx, my)


def build_cards():
    deck = group('Deck',instruments,(-.173,0,0))
    shelf = group('Rack',instruments,(0,0,.071),deck,19)
    m=Builder()
    for s in [-1,1]:
        x = s*.075
        m.rod((x,-.130,.006),(x,.134,.006), .0055, patina)
        m.rod((x,.107,.006),(x,.107,.101), .006, satin)
        m.rod((x,-.125,.007),(x,.123,.100), .005, gold)
        for y in [-.130,.130]:
            m.turn([(.013,.0009,dark),(.013,.005,gold),(.010,.009,satin)],16,(x,y,0))
    m.rod((-.106,-.139,.012),(.106,-.139,.012),.0057,satin)
    m.rod((-.092,.107,.053),(.092,.107,.053),.003,patina)
    m.finish('Bookrest',instruments,parent=deck)
    w,h=.210,.210*720/509
    m=Builder()
    corners=list(rounded(w,h,.008))
    count=len(corners)
    for k in range(6):
        dx,dy,turn=(.002*cos(k*1.9),.002*sin(k*1.9),.027*sin(k*4)) if k!=5 else (0,0,0)
        start=-.010+.0037*k
        rows=[]
        for z in (start,start+.0029,start+.00365):
            rows.append([m.vertex((x*cos(turn)-y*sin(turn)+dx,x*sin(turn)+y*cos(turn)+dy,z)) for x,y in corners])
        m.face(rows[0][::-1],dark)
        for j,(lo,hi) in enumerate(zip(rows,rows[1:])):
            for i in range(count):
                m.face((lo[i-1],lo[i],hi[i],hi[i-1]),paper if not j else patina)
        m.face(rows[-1],dark)
    for s in [-1,1]:
        x=s*.071
        m.box((x,-h*.5-.002,.002),.024,.006,.035,0,satin)
        m.box((x,-h*.5+.002,.019),.023,.012,.003,0,gold)
    m.finish('DeckEdges',instruments,parent=shelf)
    m=Builder()
    m.poly([(x,y,.0127) for x,y in corners],weather,[(x/w+.5,y/h+.5) for x,y in corners])
    m.finish('Front',instruments,parent=shelf)
    # A reversible cover is supplied as its own mesh for unannounced weather.
    m=Builder()
    rosette(m,0,0,.067,.01245,gold,satin,16)
    for r,wid in [(.071,.002),(.076,.001)]:
        m.band(r,r,wid,.01239,foil,n=48,p=2)
    for x in [-.094,.094]:
        m.box((x,0,.01239),.002,.272,0,0,foil)
    for y in [-.135,.135]:
        m.box((0,y,.01239),.188,.002,0,0,foil)
    m.finish('Back',instruments,parent=shelf)


def aim(obj, target):
    obj.rotation_euler=(Vector(target)-obj.location).to_track_quat('-Z','Y').to_euler()


def setup_studio():
    scene.world = bpy.data.worlds.new('Dusk')
    scene.world.use_nodes = True
    world = scene.world.node_tree.nodes['Background']
    world.inputs['Color'].default_value=(.16,.24,.35,1)
    world.inputs['Strength'].default_value=.42
    for name, location, wattage, color, size, size_y in [
        ('Key',(-1.5,-1.35,2.75),143,(1,.87,.70),2.4,1.25),
        ('Sea light',(1.7,-.36,1.45),59,(.60,.81,1),1.5,1.4),
        ('Amber rim',(0,1.52,1.65),98,(1,.74,.43),1.85,.32),
        ('Skylight',(-1.5,1.0,.64),55,(.59,.84,1),.38,1.15),
        ('Long fill',(.15,-2.1,.21),34,(1,.82,.60),1.8,.34)
    ]:
        light=bpy.data.lights.new(name,'AREA')
        light.energy=wattage
        light.shape='RECTANGLE'
        light.size,light.size_y=size,size_y
        light.color=color
        obj=bpy.data.objects.new(name,light)
        obj.location=location
        studio.objects.link(obj)
        aim(obj,(0,0,0))
    cam=bpy.data.cameras.new('Perspective')
    camera=bpy.data.objects.new('Camera',cam)
    studio.objects.link(camera)
    scene.camera=camera
    camera.location=(1.05,-2.38,1.69)
    cam.lens=48
    cam.clip_start=.01
    aim(camera,(0,0,-.055))
    m=Builder()
    m.box((0,0,-.214),200,200,0,0,floor_mat)
    ground=m.finish('Ground',studio)
    ground.hide_set(True)
    scene.render.engine='CYCLES'
    scene.cycles.samples=32
    scene.cycles.max_bounces=5
    scene.cycles.use_denoising=True
    scene.render.resolution_x=1920
    scene.render.resolution_y=1240
    scene.render.resolution_percentage=100
    scene.render.image_settings.file_format='PNG'
    scene.render.filepath='//天文台观测桌-透视.png'
    scene.view_settings.view_transform='AgX'
    scene.view_settings.look='AgX - Medium High Contrast'
    for screen in bpy.data.screens:
        for area in screen.areas:
            if area.type=='VIEW_3D':
                region=area.spaces.active.region_3d
                region.view_perspective='CAMERA'
                region.view_camera_zoom=1
                area.spaces.active.shading.color_type='MATERIAL'
                area.spaces.active.overlay.show_overlays=False
    return camera


build_table()
build_observatory()
build_dial()
build_cards()
bpy.context.view_layer.update()
glb = OUT / '天文台观测桌.glb'
bpy.ops.export_scene.gltf(filepath=str(glb),export_format='GLB',export_yup=True,
                          export_animations=False, export_cameras=False,export_lights=False,
                          export_materials='EXPORT', export_extras=True, export_texcoords=True,
                          export_image_format='AUTO',export_normals=True)
(RUNTIME / 'observatory.glb').write_bytes(glb.read_bytes())
setup_studio()
bpy.ops.file.pack_all()
bpy.ops.wm.save_as_mainfile(filepath=str(OUT / '天文台观测桌.blend'),compress=True)
print('OBSERVATORY COMPLETE', glb.stat().st_size, 'bytes')
