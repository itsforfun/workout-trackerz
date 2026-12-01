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
from mathutils import Matrix, Vector, kdtree

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT_DIR = args[0] if args else os.path.join(ROOT, 'models')

# The frame the app's camera is set up for: figure height (m) and the depth centre of the torso (Blender Y)
FRAME = {'height': 1.709, 'torso_y': 0.0}

FIGURES = {
    # Athletic and clearly male: broader shoulders, V-shaped torso, more muscle
    'm': {'file': 'body.glb', 'arm_angle': 9,   # his lats and shoulders already push the arms out
          'macros': {'gender': 1.0, 'muscle': 0.82, 'weight': 0.44, 'proportions': 1.0},
          'shape': {'torso/torso-vshape-incr': 0.5, 'torso/measure-shoulder-dist-incr': 0.2,
                    'torso/measure-waist-circ-decr': 0.35, 'torso/torso-muscle-pectoral-incr': 0.3,
                    'torso/torso-muscle-dorsi-incr': 0.3}},
    # Athletic and clearly female: toned, natural bust, an hourglass silhouette
    'f': {'file': 'body-female.glb', 'arm_angle': 15,
          'macros': {'gender': 0.0, 'muscle': 0.6, 'weight': 0.45, 'proportions': 1.0, 'cupsize': 0.45, 'firmness': 0.55},
          'shape': {'torso/measure-waist-circ-decr': 0.55, 'torso/measure-hips-circ-incr': 0.34,
                    'buttocks/buttocks-volume-incr': 0.41, 'hip/hip-scale-horiz-incr': 0.15,
                    'torso/torso-vshape-decr': 0.25, 'torso/measure-shoulder-dist-decr': 0.15}},
}
GROOVE = 0.0056        # metres pressed in along each border between groups
HEAD_GROOVE = 0.0052    # ... and between the heads inside one group (deltoid heads, quad parts …)
BULGE = 0.0066         # metres each muscle head rises toward its middle, so it reads as a muscle
BULGE_REACH = 0.045    # metres from a border over which that rise builds up
LINE = 0.009           # metres over which the dark line along a border fades out
LINE_DARK = 0.0       # how dark that line is between groups (0 black … 1 none)
HEAD_DARK = 0.02       # ... and between heads
LABEL_PASSES = 3       # majority filter on vertex labels before the borders are cut
FOREARM_BEND = 13      # degrees the forearm hangs forward of straight down
FINGER_CURL = 24       # degrees each finger joint bends, for relaxed hands instead of splayed ones
HEAD_PLANES = 0.013    # how broad the face's planes are (1 - cos of about 9 degrees); larger = blanker
HEAD_FACE = 0.88        # share of the sculpted face against the plain egg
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
    for side, sign in (('L', 1), ('R', -1)):
        pb = rig.pose.bones[f'lowerarm01.{side}']
        current = ((rig.matrix_world @ rig.pose.bones[f'wrist.{side}'].head) - (rig.matrix_world @ pb.head)).normalized()
        a, f = math.radians(spec['arm_angle'] * 0.6), math.radians(FOREARM_BEND)
        target = Vector((sign * math.sin(a), -math.sin(f), -math.cos(f))).normalized()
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


def soften(obj, marks, bones, female):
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
    # No nipple detail: around the foremost point of each side of the chest the skin becomes one plain, rounded form
    marked_z = [bm.verts[i].co.z for i, m in enumerate(marks) if m & {'nipple', 'nippleTip'}]
    level = sum(marked_z) / len(marked_z) if marked_z else lo + 0.72 * height
    torso = [v for v, b in zip(bm.verts, bones) if b.startswith(('spine', 'breast', 'clavicle')) and v.link_faces]
    tips = []
    for sign in (1, -1):
        side = [v for v in torso if v.co.x * sign > 0.03 and abs(v.co.z - level) < 0.07]
        if side:
            tips.append(min(side, key=lambda v: v.co.y).co.copy())
    tips += [bm.verts[i].co.copy() for i, m in enumerate(marks) if m & {'nipple', 'nippleTip'}][::2]
    near = lambda r: [v for v in torso if min((v.co - c).length for c in tips) < r] if tips else []
    private = [bm.verts[i] for i, m in enumerate(marks) if 'genitals' in m]
    for _ in range(30):
        bmesh.ops.smooth_vert(bm, verts=private, factor=0.5, use_axis_x=True, use_axis_y=True, use_axis_z=True)
    face_bones = ('head', 'jaw', 'special', 'oris', 'tongue', 'levator', 'orbicularis', 'temporalis', 'oculi', 'risorius', 'eye')
    head = list({v for v in head} | {bm.verts[i] for i, b in enumerate(bones) if b.startswith(face_bones)})
    mannequin_head(bm, head, lo, height)
    hands = [bm.verts[i] for i, b in enumerate(bones) if b.startswith(('finger', 'metacarpal'))]
    for _ in range(8):
        bmesh.ops.smooth_vert(bm, verts=hands, factor=0.5, use_axis_x=True, use_axis_y=True, use_axis_z=True)
    # One rounded dome: the depth of the skin is averaged over a wide area around each tip, fading out at the edge
    front = [v for v in torso if v.normal.y < 0.2]
    XZ = np.array([(v.co.x, v.co.z) for v in front]); Y = np.array([v.co.y for v in front])
    sigma, inner, outer = (0.032, 0.06, 0.105) if female else (0.03, 0.05, 0.085)
    newy = Y.copy()
    for q, v in enumerate(front):
        r = min(math.hypot(v.co.x - c.x, v.co.z - c.z) for c in tips) if tips else 9
        if r < outer:
            w = np.exp(-((XZ - XZ[q]) ** 2).sum(axis=1) / (2 * sigma * sigma))
            t = min(max((outer - r) / (outer - inner), 0.0), 1.0)
            t = t * t * (3 - 2 * t)
            newy[q] = (1 - t) * Y[q] + t * float((w * Y).sum() / w.sum())
    for v, y in zip(front, newy):
        v.co.y = y
    TIPS[:] = [obj.matrix_world @ c for c in tips]
    for radius, passes in ((0.034, 260 if not female else 30), (0.075, 12)):
        zone = near(radius)
        for _ in range(passes):
            bmesh.ops.smooth_vert(bm, verts=zone, factor=0.5, use_axis_x=True, use_axis_y=True, use_axis_z=True)
    for _ in range(2):
        bmesh.ops.smooth_vert(bm, verts=bm.verts[:], factor=0.3, use_axis_x=True, use_axis_y=True, use_axis_z=True)
    bm.to_mesh(obj.data)
    bm.free()


TIPS = []       # the foremost points of the chest, where the skin's shading is kept perfectly plain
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
    n = (1 - 0.35 * t) * normals[sel] + 0.35 * t * g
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
    w = np.exp(-(1.0 - d @ d.T) / HEAD_PLANES)
    r_smooth = (w @ r) / w.sum(axis=1)
    # Blend toward an egg: an ellipsoid fitted to the skull, so no trace of eyes, nose or mouth is left
    upper = P[P[:, 2] > -0.02]
    a = (upper[:, 0].max() - upper[:, 0].min()) / 2
    b = (upper[:, 1].max() - upper[:, 1].min()) / 2
    c = P[:, 2].max()
    yc = (upper[:, 1].max() + upper[:, 1].min()) / 2
    lower_c = c * 1.25                                  # a longer lower half: the jaw tapers like an egg
    cz = np.where(d[:, 2] >= 0, c, lower_c)
    a, b, c, lower_c = a * 0.83, b * 0.86, c * 0.9, lower_c * 0.95   # a smaller head makes the body look taller
    cz = np.where(d[:, 2] >= 0, c, lower_c)
    jaw = 1 - 0.26 * np.clip(-d[:, 2], 0, 1) ** 1.5      # the face narrows toward the chin
    r_egg = 1.0 / np.sqrt((d[:, 0] / (a * jaw)) ** 2 + (d[:, 1] / b) ** 2 + (d[:, 2] / cz) ** 2)
    # the egg is centred on the skull, not exactly on our centre: shift its depth to the skull's middle
    r_egg = r_egg + d[:, 1] * yc
    r_smooth = HEAD_FACE * 0.9 * r_smooth + (1 - HEAD_FACE) * r_egg   # an abstract face: broad planes over the egg
    HEAD_FIT.update(centre=np.array(centre), a=a, b=b, c=c, lower_c=lower_c, yc=yc,
                    above=lo + HEAD_FROM * height, fade=0.02 * height)
    base = lo + HEAD_FROM * height
    for v, rs, dv in zip(live, r_smooth, d):
        t = min(max((v.co.z - base) / (0.035 * height), 0.0), 1.0)
        t = t * t * (3 - 2 * t)
        rr = (1 - t) * (v.co - centre).length + t * rs
        v.co = centre + Vector(dv) * rr
    # A light pass now that the head is an egg: erases the seams left where the eye and mouth openings were closed
    for _ in range(14):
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

    def delt_line(zz):
        """Where the chest meets the shoulder: from the middle of the collarbone out and down to the armpit."""
        t = min(max((zz - armpit) / (0.11 * u), 0.0), 1.0)
        return (0.17 - 0.038 * t) * u

    def glute_fold(ax):
        """The lower edge of the glutes: a curve, lowest in the middle of each side."""
        return fold - 0.008 * u + 9.0 / u * (ax - 0.085 * u) ** 2

    def abs_width(zz):
        t = min(max((ab_top - zz) / (ab_top - ab_bottom), 0.0), 1.0)
        w = (0.068 - 0.02 * t) * u
        if t > 0.7:                                   # a long, even curve into the pelvis
            w *= math.sqrt(max(0.0, 1 - ((t - 0.7) / 0.3) ** 2))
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
        elif bone.startswith('shoulder') and front and ax < delt_line(zz) and (not female or zz > fan_bottom(ax)) and n[2] < 0.75:
            lab = 'g_ch'                              # under the collarbone: the top of the chest
        elif bone.startswith('shoulder') and ax < 0.115 * u and (n[2] > 0.5 or back):
            lab = 'g_tp'
        elif bone.startswith(('upperarm', 'shoulder')):
            side = 'L' if x >= 0 else 'R'
            shoulder, elbow = joints[f'upperarm01.{side}'].z, joints[f'lowerarm01.{side}'].z
            # The deltoid tapers to a point on the outside of the arm; the forearm climbs past the elbow there
            if zz > shoulder - (0.05 + 0.095 * max(0.0, out) ** 1.6) * u:
                lab = 'g_sh'
            elif out > 0.2 and zz < elbow + 0.05 * u * out:
                lab = 'g_fa'
            else:
                lab = 'g_bi' if n[1] < 0 else 'g_tr'
        elif bone.startswith('lowerleg'):
            knee = joints['lowerleg01.L' if x >= 0 else 'lowerleg01.R'].z
            lab = 'g_qd' if front and zz > knee - 0.015 * u else 'g_cf'   # the quads reach the kneecap
        elif bone.startswith('upperleg'):
            leg = joints['lowerleg01.L' if x >= 0 else 'lowerleg01.R']
            if back and zz > glute_fold(ax):
                lab = 'g_gl'
            elif back and zz < leg.z + 0.05 * u * (1 - abs(x - leg.x) / (0.035 * u)):
                lab = 'g_cf'                          # the calf heads rise between the hamstrings behind the knee
            elif out < -0.6 and n[1] > -0.45:
                lab = 'g_ad'                          # only skin facing the other leg
            elif back or (n[1] > 0.1 and out < 0.6):
                lab = 'g_hm'
            else:
                lab = 'g_qd'
        elif bone.startswith(('pelvis', 'root')):
            if (back and zz > glute_fold(ax)) or (out > 0.6 and zz > fold):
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
                    lab = 'g_ch' if ax < delt_line(zz) else 'g_sh'     # his chest: the whole pectoral
                elif female and fan_bottom(ax) < zz < neck - 0.02 * u - 0.08 * ax:
                    lab = 'g_ch' if ax < delt_line(zz) else 'g_sh'     # her chest: a fan above the bust to the armpit
                elif female and zz >= bust_low:
                    lab = 'rest'                       # the bust is never coloured
                elif zz > crest - 0.06 * u:
                    lab = 'g_ab' if ax < abs_width(zz) else 'g_ob'
            else:       # the sides of the torso
                lab = 'g_ub' if zz > bust_low else ('g_ob' if zz > crest - 0.06 * u else 'rest')
        labels.append(lab)
    landmarks = {'apex': apex, 'crest': crest, 'neck': neck, 'u': u, 'hip': hip_joint, 'armpit': armpit, 'bust_low': bust_low}
    print('landmarks: apex', round(apex, 3), 'bust', round(bust_low, 3), round(bust_top, 3), 'crest', round(crest, 3),
          'hip', round(hip_joint, 3), 'fold', round(fold, 3), 'armpit', round(armpit, 3), 'neck', round(neck, 3))
    return np.array(labels, dtype=object), landmarks


def write_glb(meshes, out):
    """meshes: list of (name, positions Nx3, normals Nx3, shade N, faces Mx3), in glTF axes (Y up, front +Z).
    Quantised (KHR_mesh_quantization): 16-bit positions, 8-bit normals, 8-bit shade as a grey vertex colour."""
    binary = bytearray()
    everything = np.concatenate([m[1] for m in meshes])
    centre = (everything.min(axis=0) + everything.max(axis=0)) / 2
    scale = float(np.abs(everything - centre).max())
    gltf = {'asset': {'version': '2.0', 'generator': 'Odyr tools/build-body-pair.py',
                      'copyright': 'Figure made with MakeHuman/MPFB (CC0)'},
            'extensionsUsed': ['KHR_mesh_quantization'], 'extensionsRequired': ['KHR_mesh_quantization'],
            'scene': 0, 'scenes': [{'nodes': list(range(len(meshes)))}],
            'nodes': [], 'meshes': [], 'accessors': [], 'bufferViews': []}

    def add(data, target, comp, count, kind, stride=None, extra=None):
        while len(binary) % 4:
            binary.append(0)
        view = {'buffer': 0, 'byteOffset': len(binary), 'byteLength': len(data), 'target': target}
        if stride:
            view['byteStride'] = stride
        gltf['bufferViews'].append(view)
        binary.extend(data)
        acc = {'bufferView': len(gltf['bufferViews']) - 1, 'componentType': comp, 'count': count, 'type': kind}
        acc.update(extra or {})
        gltf['accessors'].append(acc)
        return len(gltf['accessors']) - 1

    for i, (name, v, n, shade, f) in enumerate(meshes):
        q = np.zeros((len(v), 4), dtype=np.int16)
        q[:, :3] = np.round((v - centre) / scale * 32767)
        pos = add(q.tobytes(), 34962, 5122, len(v), 'VEC3', 8,
                  {'normalized': True, 'min': q[:, :3].min(axis=0).tolist(), 'max': q[:, :3].max(axis=0).tolist()})
        qn = np.zeros((len(v), 4), dtype=np.int8)
        qn[:, :3] = np.round(n * 127)
        nrm = add(qn.tobytes(), 34962, 5120, len(v), 'VEC3', 4, {'normalized': True})
        qc = np.full((len(v), 4), 255, dtype=np.uint8)
        qc[:, :3] = np.round(np.clip(shade, 0, 1) * 255)[:, None]
        col = add(qc.tobytes(), 34962, 5121, len(v), 'VEC3', 4, {'normalized': True})
        idx_type, idx_np = (5123, np.uint16) if len(v) < 65536 else (5125, np.uint32)
        k = add(f.astype(idx_np).ravel().tobytes(), 34963, idx_type, f.size, 'SCALAR')
        gltf['meshes'].append({'name': name, 'primitives': [{'attributes': {'POSITION': pos, 'NORMAL': nrm, 'COLOR_0': col}, 'indices': k}]})
        gltf['nodes'].append({'name': name, 'mesh': i, 'translation': [float(c) for c in centre], 'scale': [scale] * 3})
    gltf['buffers'] = [{'byteLength': len(binary)}]
    js = json.dumps(gltf, separators=(',', ':')).encode()
    js += b' ' * (-len(js) % 4)
    while len(binary) % 4:
        binary.append(0)
    with open(out, 'wb') as fh:
        fh.write(struct.pack('<III', 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(binary)))
        fh.write(struct.pack('<II', len(js), 0x4E4F534A) + js)
        fh.write(struct.pack('<II', len(binary), 0x004E4942) + binary)


def refine(pts, polygons, bones, marks, keep):
    """Split every triangle that touches a kept vertex (the muscles) into four, following the surface's curve
    (Phong tessellation) so the finer skin is round, not faceted. Neighbours are split to match, so no cracks.
    Head, hands and feet keep their own (already dense) mesh."""
    tris = [(p[0], p[k], p[k + 1]) for p in polygons for k in range(1, len(p) - 1)]
    normals = vertex_normals(pts, np.array(tris, dtype=np.int64))
    pts = [np.array(p) for p in pts]
    bones, marks = list(bones), list(marks)
    split = {}
    for t in tris:
        if any(keep[k] for k in t):
            for a, b in ((t[0], t[1]), (t[1], t[2]), (t[2], t[0])):
                key = (min(a, b), max(a, b))
                if key in split:
                    continue
                pa, pb = pts[a], pts[b]
                m = (pa + pb) / 2
                proj = (m - np.dot(m - pa, normals[a]) * normals[a] + m - np.dot(m - pb, normals[b]) * normals[b]) / 2
                split[key] = len(pts)
                pts.append(0.3 * m + 0.7 * proj)
                bones.append(bones[a] if a < b else bones[b])
                marks.append(marks[a] & marks[b])
    out = []
    for a, b, c in tris:
        m = [split.get((min(p, q), max(p, q))) for p, q in ((a, b), (b, c), (c, a))]
        n = sum(x is not None for x in m)
        if n == 0:
            out.append((a, b, c))
        elif n == 3:
            out += [(a, m[0], m[2]), (m[0], b, m[1]), (m[2], m[1], c), (m[0], m[1], m[2])]
        else:
            # rotate until the first edge is split (and, with two, the second as well)
            v, e = [a, b, c], m
            while e[0] is None or (n == 2 and e[1] is None):
                v, e = v[1:] + v[:1], e[1:] + e[:1]
            if n == 1:
                out += [(v[0], e[0], v[2]), (e[0], v[1], v[2])]
            else:
                out += [(e[0], v[1], e[1]), (v[0], e[0], e[1]), (v[0], e[1], v[2])]
    return np.array(pts), [list(t) for t in out], bones, marks


def label_heads(pts, normals, labels, joints, lm, female):
    """The heads inside each group ('g_sh#1'): where they sit along the limb and around it."""
    u, hip, armpit, neck, apex, bust_low, crest = (lm[k] for k in ('u', 'hip', 'armpit', 'neck', 'apex', 'bust_low', 'crest'))
    ab = np.array([l == 'g_ab' for l in labels])
    ab_lo, ab_hi = (pts[ab, 2].min(), pts[ab, 2].max()) if ab.any() else (0, 1)
    out = []
    for p, n, lab in zip(pts, normals, labels):
        if not lab.startswith('g_'):
            out.append(lab)
            continue
        x, y, z = p
        side = 'L' if x >= 0 else 'R'
        sgn = 1 if x >= 0 else -1
        ax = abs(x)
        h = 0

        def limb(a, b):
            """t along the bone a→b, sideways offset (+ outward) and forward offset, both as shares of the local radius"""
            A, B = np.array(joints[f'{a}.{side}']), np.array(joints[f'{b}.{side}'])
            t = float(np.dot(p - A, B - A) / np.dot(B - A, B - A))
            c = A + (B - A) * t
            r = p - c
            return t, r[0] * sgn, -r[1]

        if lab == 'g_sh':
            J = joints[f'upperarm01.{side}']
            a = math.degrees(math.atan2((x - J.x) * sgn + 0.004, -(y - J.y)))
            h = 0 if a < 38 else 1 if a < 118 else 2
        elif lab == 'g_bi':
            t, o, _f = limb('upperarm01', 'lowerarm01')
            h = 0 if o > 0.002 * u else 1
        elif lab == 'g_tr':
            t, o, _f = limb('upperarm01', 'lowerarm01')
            h = 2 if t > 0.74 - 2.2 * abs(o - 0.004) / u else (0 if o > 0.004 * u else 1)
        elif lab == 'g_fa':
            t, o, f = limb('lowerarm01', 'wrist')
            a = math.degrees(math.atan2(o, f)) + 40 * t
            h = 0 if -20 < a < 80 else 1 if a >= 80 else 2
        elif lab == 'g_ch':
            h = (0 if z > apex + 0.098 * u - 0.32 * ax else 1) if not female else 0
            h += 4 * (x >= 0)
        elif lab == 'g_ab':
            frac = (z - ab_lo) / (ab_hi - ab_lo)
            rows = (0.36, 0.585, 0.79) if not female else (0.42, 0.63, 0.82)
            h = sum(frac > r for r in rows) + 8 * (x >= 0)
        elif lab == 'g_ob':
            # serratus: fingers stepping down the ribs at the front of the side; below them the oblique
            low = bust_low - (0.075 if not female else 0.05) * u
            v = z + 0.55 * (ax - 0.1 * u)
            h = 1 + int((v - low) // (0.034 * u)) if v > low and z > crest + 0.06 * u else 0
            h += 8 * (x >= 0)
        elif lab == 'g_tp':
            # two sweeps from the spine to the shoulder, not flat bars
            h = (1 if z > armpit + 0.05 * u + 0.28 * ax else 0) + 4 * (x >= 0)
        elif lab == 'g_ub':
            # above: the muscles on the shoulder blade, in two bands; below: the lat
            edge = armpit - 0.055 * u + 0.35 * (ax - 0.1 * u)
            h = (0 if z < edge else 1 if z < edge + 0.062 * u else 2) if n[1] > 0.1 else 0
            h += 4 * (x >= 0)
        elif lab == 'g_lb':
            h = int(x >= 0)
        elif lab == 'g_gl':
            h = (1 if z > hip + 0.052 * u + 0.5 * (0.1 * u - ax) and z > hip + 0.01 * u else 0) + 4 * (x >= 0)
        elif lab == 'g_qd':
            t, o, f = limb('upperleg01', 'lowerleg01')
            r = math.hypot(o, f) or 1
            w = 0.46 * min(1.0, max(0.0, (0.95 - t) / 0.42))
            c = -0.12 + 0.22 * t * 0
            q = o / r - c
            h = 0 if abs(q) < w else (1 if q > 0 else 2)
        elif lab == 'g_hm':
            t, o, _f = limb('upperleg01', 'lowerleg01')
            h = 0 if o > -0.004 * u else 1
        elif lab == 'g_ad':
            t, o, f = limb('upperleg01', 'lowerleg01')
            h = 0 if f > 0.012 * u else 1
        elif lab == 'g_cf':
            t, o, f = limb('lowerleg01', 'foot')
            if f > 0.006 * u:
                h = 0 if o > -0.004 * u else 1         # tibialis / inner shin
            else:
                low = 0.47 - 1.5 * max(0.0, o) / u * 0.6
                h = 4 if t > low + (0.03 if o < 0 else 0) else (2 if o > 0 else 3)
        out.append(f'{lab}#{h}')
    return out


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


def flow_labels(polygons, labels, passes):
    """Every label spreads a little over the surface; what is strongest at each point wins. Returns the labels and
    the strengths, so borders can be cut exactly where two muscles balance: smooth curves, not mesh steps."""
    names = sorted(set(labels))
    col = {n: i for i, n in enumerate(names)}
    score = np.zeros((len(labels), len(names)), dtype=np.float32)
    score[np.arange(len(labels)), [col[l] for l in labels]] = 1
    edges = {(min(p, q), max(p, q)) for poly in polygons for p, q in zip(poly, poly[1:] + poly[:1])}
    e = np.array(sorted(edges), dtype=np.int64)
    degree = np.bincount(e.ravel(), minlength=len(labels)).astype(np.float32)
    for _ in range(passes):
        total = np.zeros_like(score)
        np.add.at(total, e[:, 0], score[e[:, 1]])
        np.add.at(total, e[:, 1], score[e[:, 0]])
        score = 0.4 * score + 0.6 * total / np.maximum(degree, 1)[:, None]
    return [names[i] for i in score.argmax(axis=1)], score, col


def cut_regions(pts, polygons, labels, score, col):
    """Triangles with one label each. Where a triangle's corners belong to different groups it is cut at the points
    on its edges where the two labels balance (marching triangles), so borders run as smooth curves.
    Returns new points, triangles, triangle labels and the set of border vertices."""
    pts = [tuple(p) for p in pts]
    mids, border = {}, set()

    def mid(a, b):
        key = (min(a, b), max(a, b))
        if key not in mids:
            a, b = key
            ia, ib = col[labels[a]], col[labels[b]]
            da, db = score[a, ia] - score[a, ib], score[b, ia] - score[b, ib]
            t = da / (da - db) if da - db > 1e-6 else 0.5
            t = min(max(float(t), 0.06), 0.94)
            pts.append(tuple((1 - t) * np.array(pts[a]) + t * np.array(pts[b])))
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


def shape_muscles(pts, tris, tlabs, border):
    """Grooves along every border (deeper between groups than between heads) and each head rounded toward its
    middle, in place. Returns the shade of each point: dark lines along the borders."""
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

    def distances(seeds, reach):
        dist = {k: 0.0 for k in seeds}
        heap = [(0.0, k) for k in seeds]
        while heap:
            d, k = heapq.heappop(heap)
            if d > dist.get(k, 9) or d > reach:
                continue
            for j in adjacency.get(k, ()):
                nd = d + float(np.linalg.norm(pts[k] - pts[j]))
                if nd < dist.get(j, 9):
                    dist[j] = nd
                    heapq.heappush(heap, (nd, j))
        return dist

    between_groups = {k for k in border if len({l.split('#')[0] for l in owner.get(k, ())}) > 1}

    def distances(keys, reach):
        """Straight distance from every point to the nearest border line (sampled every millimetre)."""
        samples = []
        for a in keys:
            samples.append(pts[a])
            for b in adjacency.get(a, ()):
                if b in keys and a < b:
                    n = int(np.linalg.norm(pts[b] - pts[a]) / 0.001)
                    samples += [pts[a] + (pts[b] - pts[a]) * (q / (n + 1)) for q in range(1, n + 1)]
        tree = kdtree.KDTree(len(samples))
        for q, c in enumerate(samples):
            tree.insert(c, q)
        tree.balance()
        out = {}
        for k in range(len(pts)):
            if k in owner:
                d = tree.find(pts[k])[2]
                if d is not None and d < reach:
                    out[k] = d
        return out

    near_any = distances(border, BULGE_REACH)
    near_group = distances(between_groups, 0.02)
    near_head = distances(border - between_groups, 0.02)
    offset = np.zeros(len(pts))
    shade = np.ones(len(pts))
    for k in range(len(pts)):
        labs = owner.get(k, set())
        # A soft valley along the border and a rounded belly away from it
        for near, depth in ((near_group, GROOVE), (near_head, HEAD_GROOVE)):
            d = near.get(k)
            if d is not None:
                offset[k] = min(offset[k], -depth * math.exp(-(d / 0.0055) ** 2))
        if k not in border and len(labs) == 1 and next(iter(labs)).startswith('g_'):
            t = min(near_any.get(k, BULGE_REACH) / BULGE_REACH, 1.0)
            offset[k] += BULGE * math.sin(t * math.pi / 2) ** 1.3
        for near, dark in ((near_group, LINE_DARK), (near_head, HEAD_DARK)):
            t = min(near.get(k, LINE) / LINE, 1.0)
            shade[k] = min(shade[k], dark + (1 - dark) * t)
    # Melt the steps: the offsets and shades flow a little into their neighbours, so muscles blend like tissue
    order = [np.fromiter(adjacency.get(k, (k,)), dtype=np.int64) for k in range(len(pts))]
    for _ in range(3):
        offset = np.array([0.65 * offset[k] + 0.35 * offset[n].mean() for k, n in enumerate(order)])
    for _ in range(3):
        shade = np.array([0.55 * shade[k] + 0.45 * shade[n].mean() for k, n in enumerate(order)])
    pts += normals * offset[:, None]
    # Polished metal shows every bump: the muscle skin is relaxed a little (Taubin, so nothing shrinks)
    skin = np.array([any(l.startswith('g_') for l in owner.get(k, ())) for k in range(len(pts))])
    for step in (0.4, -0.42, 0.4, -0.42, 0.4, -0.42):
        mean = np.array([pts[n].mean(axis=0) for n in order])
        pts[skin] += step * (mean - pts)[skin]
    return shade, order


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


def contrapposto(p):
    """A relaxed classical stance, as one smooth bend of the finished figure (labels are made on the straight one):
    weight on one leg with the hip out, shoulders tilted the other way, a light twist, the head turned a little,
    the other knee soft. p: points in the app's frame (metres, Z up, front -Y)."""
    H = FRAME['height']
    x, y, z = p[:, 0].copy(), p[:, 1].copy(), p[:, 2].copy()
    h = z / H
    bell = lambda c, w: np.exp(-((h - c) / w) ** 2)
    smooth = lambda a, b: (lambda t: t * t * (3 - 2 * t))(np.clip((h - a) / (b - a), 0, 1))
    # the soft knee: the leg on the -x side bends forward a little
    side = np.clip(-x / 0.05, 0, 1)
    y -= 0.05 * bell(0.29, 0.085) * side * (h < 0.5)
    # hips out to +x and tilted up there; shoulders tilted down there
    z += 0.06 * x * bell(0.55, 0.10) - 0.06 * x * bell(0.80, 0.08)
    x += 0.024 * bell(0.54, 0.17) * smooth(0.02, 0.3) - 0.008 * smooth(0.6, 0.85)
    # twist around the body's axis: hips one way, chest the other, head further
    a = np.radians(-3.0 * bell(0.54, 0.12) + 5.0 * smooth(0.6, 0.8) + 9.0 * smooth(0.845, 0.89))
    c, sn = np.cos(a), np.sin(a)
    return np.stack([c * x - sn * y, sn * x + c * y, z], axis=1)


def build(sex, spec):
    clear()
    HEAD_FIT.clear()
    female = sex == 'f'
    obj, bones, marks, joints = make_figure(spec)
    soften(obj, marks, bones, female)
    pts = np.array([obj.matrix_world @ v.co for v in obj.data.vertices])
    polygons = [list(p.vertices) for p in obj.data.polygons]
    coarse, _ = label_vertices(pts, polygon_normals(pts, polygons), bones, marks, joints, female)
    pts, polygons, bones, marks = refine(pts, polygons, bones, marks, [l.startswith('g_') or b.startswith(('spine', 'breast', 'clavicle', 'pelvis')) for l, b in zip(coarse, bones)])
    normals = polygon_normals(pts, polygons)
    vertex_labels, landmarks = label_vertices(pts, normals, bones, marks, joints, female)
    vertex_labels = smooth_vertex_labels(vertex_labels, polygons)
    vertex_labels, _, _ = flow_labels(polygons, vertex_labels, 45)          # the muscles' own outlines first
    heads = label_heads(pts, normals, vertex_labels, joints, landmarks, female)
    vertex_labels, score, col = flow_labels(polygons, smooth_vertex_labels(heads, polygons), 7)
    pts, faces, labels, border = cut_regions(pts, polygons, vertex_labels, score, col)
    smooth_borders(pts, faces, border, passes=36)
    shade, order = shape_muscles(pts, faces, labels, border)
    normals = vertex_normals(pts, faces)
    for _ in range(2):                      # calm reflections: each normal leans a little toward its neighbours
        normals = 0.5 * normals + 0.5 * np.array([normals[n].mean(axis=0) for n in order])
        normals /= np.maximum(np.linalg.norm(normals, axis=1, keepdims=True), 1e-9)
    if TIPS and not female:
        # Around the chest tips the shading follows the broad form only: no dot can catch the light
        near = np.min([np.linalg.norm((pts - np.array(c))[:, [0, 2]], axis=1) + np.maximum(0, pts[:, 1] - c[1] - 0.06) * 9 for c in TIPS], axis=0)
        w = np.clip((0.05 - near) / 0.025, 0, 1)[:, None]
        wide = normals.copy()
        for _ in range(60):
            wide = np.where(w > 0, 0.4 * wide + 0.6 * np.array([wide[n].mean(axis=0) if w[k, 0] > 0 else wide[k] for k, n in enumerate(order)]), wide)
        normals = (1 - w) * normals + w * wide
        normals /= np.maximum(np.linalg.norm(normals, axis=1, keepdims=True), 1e-9)
    # The folded slivers left where eyes and mouth were closed must not draw lines: the head's shading is calmed
    if HEAD_FIT:
        head = np.nonzero(pts[:, 2] > HEAD_FIT['above'])[0]
        for _ in range(24):
            normals[head] = np.array([0.4 * normals[k] + 0.6 * normals[order[k]].mean(axis=0) for k in head])
            normals[head] /= np.maximum(np.linalg.norm(normals[head], axis=1, keepdims=True), 1e-9)
    egg_normals(pts, normals)
    # The app's frame: same height for both, feet on the floor, torso centred
    lo = pts.min(axis=0)
    pts = (pts - np.array([0.0, 0.0, lo[2]])) * (FRAME['height'] / (pts[:, 2].max() - lo[2]))
    band = (pts[:, 2] > 0.95) & (pts[:, 2] < 1.35)
    pts[:, 0] -= (pts[band, 0].min() + pts[band, 0].max()) / 2
    pts[:, 1] -= (pts[band, 1].min() + pts[band, 1].max()) / 2 - FRAME['torso_y']
    posed = contrapposto(pts)
    lean = contrapposto(pts + normals * 1e-4) - posed
    normals = lean / np.maximum(np.linalg.norm(lean, axis=1, keepdims=True), 1e-12)
    pts = posed
    # Blender (Z up, front -Y) to glTF (Y up, front +Z)
    to_gltf = lambda a: np.stack([a[:, 0], a[:, 2], -a[:, 1]], axis=1)
    pts_g, nrm_g = to_gltf(pts), to_gltf(normals)
    meshes = []
    groups = np.array([l.split('#')[0] for l in labels], dtype=object)   # the heads of a muscle are one mesh
    for name in sorted(set(groups)):
        fs = faces[groups == name]
        used, inverse = np.unique(fs.ravel(), return_inverse=True)
        meshes.append((name, pts_g[used], nrm_g[used], shade[used], inverse.reshape(-1, 3)))
    out = os.path.join(OUT_DIR, spec['file'])
    write_glb(meshes, out)
    print(sex, 'groups', len([m for m in meshes if m[0].startswith('g_')]), 'height', round(float(pts[:, 2].max()), 3),
          'm;', os.path.getsize(out) // 1024, 'KB ->', out)


os.makedirs(OUT_DIR, exist_ok=True)
for sex, spec in FIGURES.items():
    build(sex, spec)
