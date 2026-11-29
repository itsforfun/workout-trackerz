"""Build Odyr's matched pair of 3D figures: models/body.glb (male) and models/body-female.glb (female).

Both are made with MPFB (MakeHuman for Blender; exported assets are CC0) from the same base mesh, so they share one
style: smooth athletic figures, arms down, same frame, featureless mannequin heads, no intimate detail. He has a
broader, more muscular build; she is curvier (narrower waist, fuller hips and glutes). The skin is split into
Odyr's 15 muscle groups by the same rules for both: which bone of the rig moves each part of the skin (MPFB's skin
weights), where it sits on the body and which way it faces. Thin grooves run between groups and a few contour lines
(abs, sternum) are pressed in, so the figures read as muscle rather than mannequins. These are regions on the
skin, not anatomical muscles. Her chest region stops above the bust; the bust is never coloured.

Run with Blender 4.5 and the MPFB extension installed (no window opens):
    /Applications/Blender.app/Contents/MacOS/Blender -b -P tools/build-body-pair.py -- [out_dir]
out_dir defaults to models/. FRAME below holds the camera frame (height and torso depth) the app is set up for,
taken from the earlier anatomy model, so both figures fill the same space.
"""
import json
import math
import os
import struct
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT_DIR = args[0] if args else os.path.join(ROOT, 'models')

# The frame the app's camera is set up for: figure height (m) and the depth centre of the torso (Blender Y)
FRAME = {'height': 1.709, 'torso_y': 0.0}

FIGURES = {
    # Athletic and clearly male: broader shoulders, V-shaped torso, more muscle
    'm': {'file': 'body.glb', 'arm_angle': 3,   # his lats and shoulders already push the arms out
          'macros': {'gender': 1.0, 'muscle': 0.78, 'weight': 0.5, 'proportions': 0.8},
          'shape': {'torso/torso-vshape-incr': 0.35, 'torso/measure-shoulder-dist-incr': 0.1,
                    'torso/measure-waist-circ-decr': 0.15, 'torso/torso-muscle-pectoral-incr': 0.3,
                    'torso/torso-muscle-dorsi-incr': 0.3}},
    # Athletic and clearly female: toned, natural bust, an hourglass silhouette
    'f': {'file': 'body-female.glb', 'arm_angle': 9,
          'macros': {'gender': 0.0, 'muscle': 0.6, 'weight': 0.5, 'proportions': 0.8, 'cupsize': 0.5, 'firmness': 0.7},
          'shape': {'torso/measure-waist-circ-decr': 0.55, 'torso/measure-hips-circ-incr': 0.34,
                    'buttocks/buttocks-volume-incr': 0.41, 'hip/hip-scale-horiz-incr': 0.15,
                    'torso/torso-vshape-decr': 0.25, 'torso/measure-shoulder-dist-decr': 0.15}},
}
GROOVE = 0.004         # metres pressed in along each border between groups
CONTOUR = 0.004        # metres pressed in along the abs and sternum lines
BULGE = 0.006          # metres each muscle group rises toward its middle, so it reads as a muscle
BULGE_REACH = 0.045    # metres from a border over which that rise builds up
LABEL_PASSES = 3       # majority filter on vertex labels before the borders are cut
FINGER_CURL = 24       # degrees each finger joint bends, for relaxed hands instead of splayed ones
HEAD_FROM = 0.875      # share of the figure's height above which the head is smoothed into a mannequin head

NEVER = ('head', 'jaw', 'special', 'oris', 'tongue', 'levator', 'orbicularis', 'temporalis', 'oculi', 'risorius',
         'eye', 'wrist', 'metacarpal', 'finger', 'foot', 'toe')
MARKS = {'nipple', 'nippleTip', 'genitals'}


def clear():
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o, do_unlink=True)


def is_bone_group(name):
    return '.' in name or name.startswith(('spine', 'neck', 'head', 'root', 'jaw'))


def make_figure(spec):
    """An MPFB human with the figure's settings, arms lowered beside the body; returns the posed mesh."""
    from bl_ext.user_default.mpfb.services.humanservice import HumanService
    from bl_ext.user_default.mpfb.services.targetservice import TargetService
    human = HumanService.create_human()
    from bl_ext.user_default.mpfb.entities.objectproperties import HumanObjectProperties
    # MPFB reads the body settings from the figure's own properties, then rebuilds its shape from them
    for name, value in spec['macros'].items():
        HumanObjectProperties.set_value(name, value, entity_reference=human)
    TargetService.reapply_macro_details(human)
    from bl_ext.user_default.mpfb.services.locationservice import LocationService
    targets = LocationService.get_mpfb_data('targets')
    for name, weight in spec['shape'].items():
        TargetService.load_target(human, os.path.join(targets, name + '.target.gz'), weight=weight)
    bpy.context.view_layer.update()
    rig = HumanService.add_builtin_rig(human, 'default')
    bpy.context.view_layer.update()
    # Lower both arms from the A-pose to hang beside the body
    for side, sign in (('L', 1), ('R', -1)):
        pb = rig.pose.bones[f'upperarm01.{side}']
        current = ((rig.matrix_world @ pb.tail) - (rig.matrix_world @ pb.head)).normalized()
        a = math.radians(spec['arm_angle'])
        target = Vector((sign * math.sin(a), 0.0, -math.cos(a))).normalized()
        rot = current.rotation_difference(target).to_matrix().to_4x4()
        pb.matrix = Matrix.Translation(pb.head) @ rot @ Matrix.Translation(-pb.head) @ pb.matrix
        bpy.context.view_layer.update()
    # Relaxed hands: each finger joint curls a little (the thumb stays)
    for side in ('L', 'R'):
        for finger in range(2, 6):
            for k in range(1, 4):
                pb = rig.pose.bones.get(f'finger{finger}-{k}.{side}')
                if pb:
                    pb.rotation_mode = 'XYZ'
                    pb.rotation_euler = (math.radians(FINGER_CURL), 0.0, 0.0)
    bpy.context.view_layer.update()
    joints = {b.name: rig.matrix_world @ b.head for b in rig.pose.bones}
    depsgraph = bpy.context.evaluated_depsgraph_get()
    ev = human.evaluated_get(depsgraph)
    mesh = bpy.data.meshes.new_from_object(ev, depsgraph=depsgraph)
    names = [g.name for g in human.vertex_groups]
    # Strongest bone and any marker groups (nipple, genitals) for each vertex, read before the groups are dropped
    bones, marks = [], []
    for v in mesh.vertices:
        best, weight, mark = '', 0.0, set()
        for g in v.groups:
            n = names[g.group]
            if n in MARKS and g.weight > 0.1:
                mark.add(n)
            if is_bone_group(n) and g.weight > weight:
                best, weight = n, g.weight
        bones.append(best)
        marks.append(mark)
    obj = bpy.data.objects.new('Figure', mesh)
    obj.matrix_world = human.matrix_world.copy()
    bpy.context.collection.objects.link(obj)
    bpy.data.objects.remove(human, do_unlink=True)
    bpy.data.objects.remove(rig, do_unlink=True)
    return obj, bones, marks, joints


def soften(obj, marks, bones):
    """A mannequin, not a portrait: a featureless head, softened hands, no nipple or genital detail (the bust keeps
    its shape), then a light pass everywhere."""
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bm.verts.ensure_lookup_table()
    zs = [v.co.z for v in bm.verts]
    lo, hi = min(zs), max(zs)
    height = hi - lo
    head = [v for v in bm.verts if v.co.z > lo + HEAD_FROM * height]
    marked = [bm.verts[i].co.copy() for i, m in enumerate(marks) if m & {'nipple', 'nippleTip'}]
    bust = [v for v in bm.verts if marked and min((v.co - c).length for c in marked[::2]) < 0.025]
    private = [bm.verts[i] for i, m in enumerate(marks) if 'genitals' in m]
    for _ in range(30):
        bmesh.ops.smooth_vert(bm, verts=private, factor=0.5, use_axis_x=True, use_axis_y=True, use_axis_z=True)
    face_bones = ('head', 'jaw', 'special', 'oris', 'tongue', 'levator', 'orbicularis', 'temporalis', 'oculi', 'risorius', 'eye')
    head = list({v for v in head} | {bm.verts[i] for i, b in enumerate(bones) if b.startswith(face_bones)})
    mannequin_head(bm, head, lo, height)
    hands = [bm.verts[i] for i, b in enumerate(bones) if b.startswith(('finger', 'metacarpal'))]
    for _ in range(8):
        bmesh.ops.smooth_vert(bm, verts=hands, factor=0.5, use_axis_x=True, use_axis_y=True, use_axis_z=True)
    for _ in range(150):
        bmesh.ops.smooth_vert(bm, verts=bust, factor=0.5, use_axis_x=True, use_axis_y=True, use_axis_z=True)
    for _ in range(2):
        bmesh.ops.smooth_vert(bm, verts=bm.verts[:], factor=0.3, use_axis_x=True, use_axis_y=True, use_axis_z=True)
    bm.to_mesh(obj.data)
    bm.free()


HEAD_FIT = {}   # the egg fitted by mannequin_head, so build() can give the head the egg's smooth normals


def egg_normals(pts, normals):
    """Above the neck blend, use the egg's own surface direction: folded slivers left where lips and eyelids met
    can't cast creases then."""
    if not HEAD_FIT:
        return
    f = HEAD_FIT
    sel = pts[:, 2] > f['above']
    p = pts[sel] - f['centre']
    cz = np.where(p[:, 2] >= 0, f['c'], f['lower_c'])
    g = np.stack([p[:, 0] / f['a'] ** 2, (p[:, 1] - f['yc']) / f['b'] ** 2, p[:, 2] / cz ** 2], axis=1)
    g /= np.maximum(np.linalg.norm(g, axis=1, keepdims=True), 1e-9)
    # fade in from the jaw so there's no line where the egg shading starts
    t = np.clip((pts[sel, 2] - f['above']) / f['fade'], 0.0, 1.0)[:, None]
    t = t * t * (3 - 2 * t)
    n = (1 - t) * normals[sel] + t * g
    normals[sel] = n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)


def mannequin_head(bm, head, lo, height):
    """A featureless, round mannequin head. The base mesh has a hollow mouth and open eye sockets, so: drop the
    faces that point into the head (mouth pocket, socket walls), close the openings, then smooth only each point's
    distance from the head's centre (never its direction), so the head stays round instead of collapsing.
    Vertices are never deleted, so the per-vertex bone and marker lists stay aligned."""
    head = set(head)
    top = lo + height
    crown = [v.co for v in head if v.co.z > top - 0.12 * height]
    centre = Vector((0.0, sum(c.y for c in crown) / len(crown), top - 0.065 * height))
    bm.normal_update()
    inward = {v for v in head if v.normal.dot((v.co - centre).normalized()) < 0.15}
    drop = [f for f in bm.faces if all(v in head for v in f.verts) and any(v in inward for v in f.verts)]
    bmesh.ops.delete(bm, geom=drop, context='FACES_ONLY')
    edges = [e for e in bm.edges if e.is_boundary and all(v in head for v in e.verts)]
    if edges:
        filled = bmesh.ops.holes_fill(bm, edges=edges, sides=0)['faces']
        # Turn the patches the same way as the skin around them, or they show as dark creases (eyes, lips)
        bmesh.ops.recalc_face_normals(bm, faces=list({f for v in head for f in v.link_faces} | set(filled)))
    live = [v for v in head if v.link_faces]
    # Low-pass the head's radius by angle (Gaussian over ~15°), so the dense face mesh is smoothed as much as the
    # rest of the head; points near the neck keep their place so the head joins the neck without a seam
    P = np.array([v.co - centre for v in live])
    r = np.linalg.norm(P, axis=1)
    d = P / r[:, None]
    w = np.exp(-(1.0 - d @ d.T) / 0.035)
    r_smooth = (w @ r) / w.sum(axis=1)
    # Blend toward an egg: an ellipsoid fitted to the skull, so no trace of eyes, nose or mouth is left
    upper = P[P[:, 2] > -0.02]
    a = (upper[:, 0].max() - upper[:, 0].min()) / 2
    b = (upper[:, 1].max() - upper[:, 1].min()) / 2
    c = P[:, 2].max()
    yc = (upper[:, 1].max() + upper[:, 1].min()) / 2
    lower_c = c * 1.25                                  # a longer lower half: the jaw tapers like an egg
    cz = np.where(d[:, 2] >= 0, c, lower_c)
    r_egg = 1.0 / np.sqrt((d[:, 0] / a) ** 2 + (d[:, 1] / b) ** 2 + (d[:, 2] / cz) ** 2)
    # the egg is centred on the skull, not exactly on our centre: shift its depth to the skull's middle
    r_egg = r_egg + d[:, 1] * yc
    r_smooth = 0.1 * r_smooth + 0.9 * r_egg
    HEAD_FIT.update(centre=np.array(centre), a=a, b=b, c=c, lower_c=lower_c, yc=yc,
                    above=lo + HEAD_FROM * height, fade=0.02 * height)
    base = lo + HEAD_FROM * height
    for v, rs, dv in zip(live, r_smooth, d):
        t = min(max((v.co.z - base) / (0.035 * height), 0.0), 1.0)
        t = t * t * (3 - 2 * t)
        rr = (1 - t) * (v.co - centre).length + t * rs
        v.co = centre + Vector(dv) * rr
    # A light pass now that the head is an egg: erases the seams left where the eye and mouth openings were closed
    for _ in range(6):
        bmesh.ops.smooth_vert(bm, verts=live, factor=0.5, use_axis_x=True, use_axis_y=True, use_axis_z=True)


def polygon_normals(pts, polygons):
    """Vertex normals from polygons of any size (fan-split for the sums)."""
    tris = np.array([(p[0], p[k], p[k + 1]) for p in polygons for k in range(1, len(p) - 1)], dtype=np.int64)
    return vertex_normals(pts, tris)


def vertex_normals(pts, faces):
    n = np.zeros_like(pts)
    fn = np.cross(pts[faces[:, 1]] - pts[faces[:, 0]], pts[faces[:, 2]] - pts[faces[:, 0]])
    for k in range(3):
        np.add.at(n, faces[:, k], fn)
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)


def label_vertices(pts, normals, bones, marks, joints, female):
    """Odyr group for each vertex. Blender axes: front is -Y, her left is +X, up is +Z."""
    z = pts[:, 2]
    height = z.max() - z.min()
    u = height / 1.66                                  # proportions below are for a 1.66 m figure
    nipple = np.array([bool(m & {'nipple', 'nippleTip'}) for m in marks])
    apex = z[nipple].mean() if nipple.any() else z.min() + 0.72 * height
    bust_top, bust_low = apex + 0.07 * u, apex - 0.065 * u
    hip_joint = (joints['upperleg01.L'].z + joints['upperleg01.R'].z) / 2
    crest = hip_joint + 0.11 * u                       # top of the pelvis
    fold = hip_joint - 0.10 * u                        # where the glutes meet the thigh
    armpit = (joints['upperarm01.L'].z + joints['upperarm01.R'].z) / 2 - 0.07 * u
    neck = joints['neck01'].z
    # Abs: widest under the chest, narrowing toward the pelvis, with a rounded lower end
    ab_top = bust_low if female else apex - 0.05 * u
    ab_bottom = hip_joint + 0.02 * u

    def fan_bottom(ax):
        """Lower edge of her chest region: above the bust in the middle, sweeping down to the armpit at the side."""
        t = min(max((ax - 0.10 * u) / (0.06 * u), 0.0), 1.0)
        return bust_top - (bust_top - armpit) * t * t * (3 - 2 * t)

    def abs_width(zz):
        t = min(max((ab_top - zz) / (ab_top - ab_bottom), 0.0), 1.0)
        w = (0.068 - 0.02 * t) * u
        if t > 0.8:
            w *= math.sqrt(max(0.0, 1 - ((t - 0.8) / 0.2) ** 2))
        return w if zz > ab_bottom else 0.0
    labels = []
    for i, (p, n, bone) in enumerate(zip(pts, normals, bones)):
        x, _y, zz = p
        ax = abs(x)
        out = n[0] * (1 if x >= 0 else -1)            # > 0 faces away from the midline
        front, back = n[1] < -0.3, n[1] > 0.3
        lab = 'rest'
        if not bone or bone.startswith(NEVER) or 'genitals' in marks[i] or (female and marks[i] & MARKS):
            lab = 'rest'
        elif bone.startswith('neck'):
            lab = 'g_tp' if back or n[2] > 0.5 else 'rest'
        elif bone.startswith('lowerarm'):
            lab = 'g_fa'
        elif bone.startswith(('upperarm', 'shoulder')):
            shoulder = joints['upperarm01.L' if x >= 0 else 'upperarm01.R'].z
            if zz > shoulder - 0.09 * u:
                lab = 'g_sh'
            else:
                lab = 'g_bi' if n[1] < 0 else 'g_tr'
        elif bone.startswith('lowerleg'):
            knee = joints['lowerleg01.L' if x >= 0 else 'lowerleg01.R'].z
            lab = 'g_qd' if front and zz > knee - 0.015 * u else 'g_cf'   # the quads reach the kneecap
        elif bone.startswith('upperleg'):
            if back and zz > fold:
                lab = 'g_gl'
            elif out < -0.6 and n[1] > -0.45:
                lab = 'g_ad'                          # only skin facing the other leg
            elif back or (n[1] > 0.1 and out < 0.6):
                lab = 'g_hm'
            else:
                lab = 'g_qd'
        elif bone.startswith(('pelvis', 'root')):
            if back or (out > 0.6 and zz > fold):
                lab = 'g_gl'
            elif front and ax < abs_width(zz):
                lab = 'g_ab'
            elif front and ax > 0.05 * u:
                # the front of the hips: lower obliques above the hip joint, the top of the thigh below it
                lab = 'g_ob' if zz > hip_joint + 0.02 * u else 'g_qd'
        else:   # spine, clavicle, breast: the torso
            if back:
                # Trapezius: a kite from the mid back, widening up to the shoulders and neck
                t_low = armpit - 0.10 * u
                kite = 0.015 * u + max(0.0, zz - t_low) / (neck - t_low) * 0.22 * u
                # Lower back: the two spinal columns, narrowing as they rise from the pelvis
                column = 0.08 * u - 0.45 * max(0.0, zz - crest)
                if zz > t_low and ax < kite:
                    lab = 'g_tp'
                elif zz > neck - 0.03 * u:
                    lab = 'g_tp'
                elif zz < (crest + armpit) / 2 + 0.02 * u and ax < column:
                    lab = 'g_lb'
                else:
                    lab = 'g_ub'
            elif front:
                if not female and apex - 0.05 * u < zz < neck - 0.02 * u:
                    lab = 'g_ch' if ax < 0.17 * u else 'g_sh'     # his chest: the whole pectoral
                elif female and fan_bottom(ax) < zz < neck - 0.02 * u - 0.08 * ax:
                    lab = 'g_ch' if ax < 0.17 * u else 'g_sh'     # her chest: a fan above the bust to the armpit
                elif female and zz >= bust_low:
                    lab = 'rest'                       # the bust is never coloured
                elif zz > crest - 0.06 * u:
                    lab = 'g_ab' if ax < abs_width(zz) else 'g_ob'
            else:       # the sides of the torso
                lab = 'g_ub' if zz > bust_low else ('g_ob' if zz > crest - 0.06 * u else 'rest')
        labels.append(lab)
    landmarks = {'apex': apex, 'crest': crest, 'neck': neck, 'u': u}
    print('landmarks: apex', round(apex, 3), 'bust', round(bust_low, 3), round(bust_top, 3), 'crest', round(crest, 3),
          'hip', round(hip_joint, 3), 'fold', round(fold, 3), 'armpit', round(armpit, 3), 'neck', round(neck, 3))
    return np.array(labels, dtype=object), landmarks


def write_glb(meshes, out):
    """meshes: list of (name, positions Nx3, normals Nx3, faces Mx3), already in glTF axes (Y up, front +Z)."""
    binary = bytearray()
    gltf = {'asset': {'version': '2.0', 'generator': 'Odyr tools/build-body-pair.py',
                      'copyright': 'Figure made with MakeHuman/MPFB (CC0)'},
            'scene': 0, 'scenes': [{'nodes': list(range(len(meshes)))}],
            'nodes': [], 'meshes': [], 'accessors': [], 'bufferViews': []}

    def add(data, target, comp, count, kind, extra=None):
        while len(binary) % 4:
            binary.append(0)
        gltf['bufferViews'].append({'buffer': 0, 'byteOffset': len(binary), 'byteLength': len(data), 'target': target})
        binary.extend(data)
        acc = {'bufferView': len(gltf['bufferViews']) - 1, 'componentType': comp, 'count': count, 'type': kind}
        acc.update(extra or {})
        gltf['accessors'].append(acc)
        return len(gltf['accessors']) - 1

    for i, (name, v, n, f) in enumerate(meshes):
        v = v.astype(np.float32)
        p = add(v.tobytes(), 34962, 5126, len(v), 'VEC3', {'min': v.min(axis=0).tolist(), 'max': v.max(axis=0).tolist()})
        q = add(n.astype(np.float32).tobytes(), 34962, 5126, len(n), 'VEC3')
        idx_type, idx_np = (5123, np.uint16) if len(v) < 65536 else (5125, np.uint32)
        k = add(f.astype(idx_np).ravel().tobytes(), 34963, idx_type, f.size, 'SCALAR')
        gltf['meshes'].append({'name': name, 'primitives': [{'attributes': {'POSITION': p, 'NORMAL': q}, 'indices': k}]})
        gltf['nodes'].append({'name': name, 'mesh': i})
    gltf['buffers'] = [{'byteLength': len(binary)}]
    js = json.dumps(gltf, separators=(',', ':')).encode()
    js += b' ' * (-len(js) % 4)
    while len(binary) % 4:
        binary.append(0)
    with open(out, 'wb') as fh:
        fh.write(struct.pack('<III', 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(binary)))
        fh.write(struct.pack('<II', len(js), 0x4E4F534A) + js)
        fh.write(struct.pack('<II', len(binary), 0x004E4942) + binary)


def smooth_vertex_labels(labels, polygons):
    """Majority filter over neighbouring vertices, so borders don't zig-zag around single odd vertices."""
    neighbours = [set() for _ in labels]
    for poly in polygons:
        for a, b in zip(poly, poly[1:] + poly[:1]):
            neighbours[a].add(b)
            neighbours[b].add(a)
    labels = list(labels)
    for _ in range(LABEL_PASSES):
        nxt = list(labels)
        for i, ns in enumerate(neighbours):
            votes = {labels[i]: 1}
            for j in ns:
                votes[labels[j]] = votes.get(labels[j], 0) + 1
            best = max(votes, key=lambda k: votes[k])
            if best != labels[i] and votes[best] >= 3:
                nxt[i] = best
        labels = nxt
    return labels


def cut_regions(pts, polygons, labels):
    """Triangles with one label each. Where a triangle's corners belong to different groups it is cut through
    the middle of its edges (marching triangles), so borders run smoothly instead of following the mesh rows.
    Returns new points, triangles, triangle labels and the set of border vertices."""
    pts = [tuple(p) for p in pts]
    mids, border = {}, set()

    def mid(a, b):
        key = (min(a, b), max(a, b))
        if key not in mids:
            pts.append(tuple((np.array(pts[a]) + np.array(pts[b])) / 2))
            mids[key] = len(pts) - 1
            border.add(mids[key])
        return mids[key]

    tris, tlabs = [], []
    for poly in polygons:
        for k in range(1, len(poly) - 1):
            a, b, c = poly[0], poly[k], poly[k + 1]
            la, lb, lc = labels[a], labels[b], labels[c]
            if la == lb == lc:
                tris.append((a, b, c)); tlabs.append(la)
            elif la != lb and lb != lc and la != lc:
                pts.append(tuple((np.array(pts[a]) + np.array(pts[b]) + np.array(pts[c])) / 3))
                o = len(pts) - 1
                border.add(o)
                mab, mbc, mca = mid(a, b), mid(b, c), mid(c, a)
                tris += [(a, mab, o), (a, o, mca), (b, mbc, o), (b, o, mab), (c, mca, o), (c, o, mbc)]
                tlabs += [la, la, lb, lb, lc, lc]
            else:
                # Rotate so the odd corner comes first, keeping the winding
                o, p, q = (a, b, c) if lb == lc else (b, c, a) if lc == la else (c, a, b)
                mop, moq = mid(o, p), mid(o, q)
                tris += [(o, mop, moq), (mop, p, q), (mop, q, moq)]
                tlabs += [labels[o], labels[p], labels[p]]
    return np.array(pts), np.array(tris, dtype=np.int64), np.array(tlabs, dtype=object), border


def shape_muscles(pts, tris, tlabs, border, landmarks, female):
    """Grooves along every border, each muscle group rounded toward its middle, a few contour lines (in place)."""
    import heapq
    normals = vertex_normals(pts, tris)
    owner = {}
    for t, lab in zip(tris, tlabs):
        for k in t:
            owner.setdefault(int(k), set()).add(lab)
    adjacency = {}
    for t in tris:
        for a, b in ((t[0], t[1]), (t[1], t[2]), (t[2], t[0])):
            adjacency.setdefault(int(a), set()).add(int(b))
            adjacency.setdefault(int(b), set()).add(int(a))
    # Distance from each vertex to the nearest border, along the surface
    dist = {k: 0.0 for k in border}
    heap = [(0.0, k) for k in border]
    while heap:
        d, k = heapq.heappop(heap)
        if d > dist.get(k, 9) or d > BULGE_REACH:
            continue
        for j in adjacency.get(k, ()):
            nd = d + float(np.linalg.norm(pts[k] - pts[j]))
            if nd < dist.get(j, 9):
                dist[j] = nd
                heapq.heappush(heap, (nd, j))
    offset = np.zeros(len(pts))
    for k in range(len(pts)):
        labs = owner.get(k, set())
        if k in border:
            offset[k] = -GROOVE
        elif len(labs) == 1 and next(iter(labs)).startswith('g_'):
            t = min(dist.get(k, BULGE_REACH) / BULGE_REACH, 1.0)
            offset[k] = BULGE * t * t * (3 - 2 * t)
    # Contour lines: the abs midline and tendon lines (three for him, two softer for her), his sternum
    u = landmarks['u']
    abs_v = np.array([k for k, labs in owner.items() if labs == {'g_ab'}], dtype=np.int64)
    if len(abs_v):
        x, z = pts[abs_v, 0], pts[abs_v, 2]
        lo, hi = z.min(), z.max()
        hit = np.abs(x) < 0.006 * u
        for frac in ((0.38, 0.6, 0.8) if not female else (0.5, 0.75)):
            hit |= np.abs(z - (lo + frac * (hi - lo))) < 0.004 * u
        offset[abs_v[hit]] -= CONTOUR * (1 if not female else 0.6)
    if not female:
        ch_v = np.array([k for k, labs in owner.items() if labs == {'g_ch'}], dtype=np.int64)
        if len(ch_v):
            offset[ch_v[np.abs(pts[ch_v, 0]) < 0.007 * u]] -= CONTOUR
    pts += normals * offset[:, None]


def smooth_borders(pts, tris, border, passes=6):
    """Relax each border line along itself, so diagonal borders run straight instead of in small steps."""
    links = {}
    for t in tris:
        for a, b in ((t[0], t[1]), (t[1], t[2]), (t[2], t[0])):
            a, b = int(a), int(b)
            if a in border and b in border:
                links.setdefault(a, set()).add(b)
                links.setdefault(b, set()).add(a)
    chain = [k for k, ns in links.items() if len(ns) == 2]   # simple points on a line (not where 3 groups meet)
    for _ in range(passes):
        new = {k: 0.5 * pts[k] + 0.25 * sum(pts[j] for j in links[k]) for k in chain}
        for k, p in new.items():
            pts[k] = p


def build(sex, spec):
    clear()
    HEAD_FIT.clear()
    female = sex == 'f'
    obj, bones, marks, joints = make_figure(spec)
    soften(obj, marks, bones)
    pts = np.array([obj.matrix_world @ v.co for v in obj.data.vertices])
    polygons = [list(p.vertices) for p in obj.data.polygons]
    vertex_labels, landmarks = label_vertices(pts, polygon_normals(pts, polygons), bones, marks, joints, female)
    vertex_labels = smooth_vertex_labels(vertex_labels, polygons)
    pts, faces, labels, border = cut_regions(pts, polygons, vertex_labels)
    smooth_borders(pts, faces, border)
    shape_muscles(pts, faces, labels, border, landmarks, female)
    normals = vertex_normals(pts, faces)
    egg_normals(pts, normals)
    # The app's frame: same height for both, feet on the floor, torso centred
    lo = pts.min(axis=0)
    pts = (pts - np.array([0.0, 0.0, lo[2]])) * (FRAME['height'] / (pts[:, 2].max() - lo[2]))
    band = (pts[:, 2] > 0.95) & (pts[:, 2] < 1.35)
    pts[:, 0] -= (pts[band, 0].min() + pts[band, 0].max()) / 2
    pts[:, 1] -= (pts[band, 1].min() + pts[band, 1].max()) / 2 - FRAME['torso_y']
    # Blender (Z up, front -Y) to glTF (Y up, front +Z)
    to_gltf = lambda a: np.stack([a[:, 0], a[:, 2], -a[:, 1]], axis=1)
    pts_g, nrm_g = to_gltf(pts), to_gltf(normals)
    meshes = []
    for name in sorted(set(labels)):
        fs = faces[labels == name]
        used, inverse = np.unique(fs.ravel(), return_inverse=True)
        meshes.append((name, pts_g[used], nrm_g[used], inverse.reshape(-1, 3)))
    out = os.path.join(OUT_DIR, spec['file'])
    write_glb(meshes, out)
    print(sex, 'groups', len([m for m in meshes if m[0].startswith('g_')]), 'height', round(float(pts[:, 2].max()), 3),
          'm;', os.path.getsize(out) // 1024, 'KB ->', out)


os.makedirs(OUT_DIR, exist_ok=True)
for sex, spec in FIGURES.items():
    build(sex, spec)
