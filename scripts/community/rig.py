"""FK and bind-space conversions for the four reviewed rigs (glTF XYZW, Y-up)."""
import numpy as np
from native import Glb, ROOT, require


def transpose(m):
    return np.swapaxes(m, -1, -2)


def rotate(m, v):
    return (m @ np.asarray(v)[..., None])[..., 0]


def unit(v):
    return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-12)


def matrix(q):
    x, y, z, w = np.moveaxis(unit(q), -1, 0)
    entries = [1-2*(y*y+z*z), 2*(x*y-z*w), 2*(x*z+y*w),
               2*(x*y+z*w), 1-2*(x*x+z*z), 2*(y*z-x*w),
               2*(x*z-y*w), 2*(y*z+x*w), 1-2*(x*x+y*y)]
    return np.stack(entries, axis=-1).reshape(q.shape[:-1] + (3, 3))


def quats(m):
    # Choose the largest component. Stable even at a 180 degree turn.
    a, b, c, d, e, f, g, h, i = np.moveaxis(m.reshape(m.shape[:-2]+(9,)), -1, 0)
    rows = np.stack([1+a-e-i, d+b, c+g, h-f,
                     d+b, 1-a+e-i, h+f, c-g,
                     c+g, h+f, 1-a-e+i, d-b,
                     h-f, c-g, d-b, 1+a+e+i], axis=-1).reshape(-1, 4, 4)
    best = rows.diagonal(axis1=1, axis2=2).argmax(axis=1)
    return unit(rows[np.arange(len(rows)), best]).reshape(m.shape[:-2]+(4,))


def slerp(q, r, u):
    dot = np.sum(q*r, axis=-1, keepdims=True)
    theta = np.arccos(np.clip(abs(dot), 0., 1.))
    w = np.sin(theta)
    a = np.where(w < 1e-6, 1-u, np.sin((1-u)*theta))
    b = np.where(w < 1e-6, u, np.sin(u*theta))
    return unit(a*q + b*r*np.where(dot < 0, -1., 1.))


def blend(a, b, t):
    return matrix(slerp(quats(a), quats(b), t))


def align(a, b):
    a, b = np.broadcast_arrays(unit(np.asarray(a)), unit(np.asarray(b)))
    return matrix(np.concatenate([np.cross(a, b), 1+np.sum(a*b, axis=-1, keepdims=True)], -1))


def array(glb, index):
    a = glb.doc['accessors'][index]
    v = glb.doc['bufferViews'][a['bufferView']]
    n = {'VEC4': 4, 'VEC3': 3, 'MAT4': 16, 'SCALAR': 1}[a['type']]
    require(a['componentType'] == 5126 and v.get('byteStride', n*4) == n*4, 'non-float curve')
    return np.frombuffer(glb.bin, '<f', a['count']*n, v['byteOffset']+a.get('byteOffset', 0)
                         ).reshape(-1, n).astype('d')


class Armature:
    def __init__(self, key, directory=ROOT/'native'):
        self.key = key
        self.kay = key.startswith('kaykit')
        self.large = key == 'kaykit-large'
        self.root = 'hips' if self.kay else 'pelvis'
        self.glb = g = Glb((directory / (key + '.glb')).read_bytes(), key)
        self.animations = {entry['name']: entry for entry in g.doc['animations']}
        skin = g.doc['skins'][0]
        matrices = np.linalg.inv(transpose(array(g, skin['inverseBindMatrices']).reshape(-1, 4, 4)))
        self.rest = {g.doc['nodes'][i]['name']: m for i, m in zip(skin['joints'], matrices)}
        self.order = []

        def add(name):
            if name in self.order:
                return
            parent = g.parents.get(name)
            if parent:
                add(parent)
            self.order.append(name)
        for name in self.rest:
            add(name)

    def sample(self, name):
        return Take(self, name)


class Take:
    def __init__(self, armature, name):
        self.armature, self.name = armature, name
        glb = armature.glb
        clip = armature.animations[name]
        self.item = clip
        curves = {}
        for c in clip['channels']:
            sampler = clip['samplers'][c['sampler']]
            require(sampler.get('interpolation', 'LINEAR') == 'LINEAR', 'curve type')
            t = c['target']
            curves[glb.doc['nodes'][t['node']]['name'], t['path']] = (
                array(glb, sampler['input'])[:, 0], array(glb, sampler['output']))
        self.steps = round(max(t[-1] for t, v in curves.values()) * 30)
        self.t = np.arange(self.steps+1) / 30
        self.p, self.r, self.s = {}, {}, {}
        self.transforms = set()
        self.translated = set()

        def sample(target, path, default):
            key = (target, path)
            if key not in curves:
                return np.broadcast_to(glb.node(target).get(path, default), (len(self.t), len(default))).astype('d')
            times, values = curves[key]
            at = np.interp(self.t, times, np.arange(len(times)))
            left = np.floor(at).astype(int)
            right = np.ceil(at).astype(int)
            u = (at-left)[:, None]
            a, b = values[left], values[right]
            if path == 'rotation':
                return slerp(a, b, u)
            return a + u*(b-a)

        for node in armature.order:
            p = sample(node, 'translation', [0., 0., 0.])
            r = matrix(sample(node, 'rotation', [0., 0., 0., 1.]))
            s = sample(node, 'scale', [1., 1., 1.])
            if np.max(abs(s-1)) > .002:
                self.transforms.add(node)
            if np.max(np.ptp(p, axis=0)) > .002:
                self.translated.add(node)
            parent = glb.parents.get(node)
            if parent:
                p = self.p[parent] + rotate(self.r[parent], self.s[parent]*p)
                r = self.r[parent] @ r
                s = self.s[parent] * s
            self.p[node], self.r[node], self.s[node] = p, r, s

    def delta(self, name):
        # All retained joint transforms are rigid. Remove the GLB bind basis
        # before applying the target's canonical rest axes.
        return self.r[name] @ transpose(self.armature.rest[name][:3, :3])

    def source_floor(self):
        levels = []
        for side in ('l', 'r'):
            ankle, toe = ('foot.'+side, 'toes.'+side) if self.armature.kay else ('foot_'+side, 'ball_'+side)
            f, b = [self.armature.rest[k][:3, 3] for k in (ankle, toe)]
            for key, offset in [(ankle, [0, -f[1], -.53*(b[2]-f[2])]), (toe, [0, -b[1], .44*(b[2]-f[2])])]:
                levels.append((self.p[key]+rotate(self.delta(key), offset))[:, 1])
        return np.min(levels, axis=0)
