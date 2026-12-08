import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { DOMAIN_MAP, INTER_DOMAIN_LINKS, NEURAL_DOMAINS } from '../../config/domains';
import { DomainId, DomainRuntimeState } from '../../types/neural';
import { getSharedParticleTexture } from './glowTexture';

function pseudoRand(seed: number): number {
  const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}

interface ParticleFieldProps {
  count: number;
  animationIntensity: number;
  domains: Record<DomainId, DomainRuntimeState>;
  activeEdges: Set<string>;
}

/**
 * Dense 3D volumetric neural cortex, branching synaptic nodes, and micro-filament mesh.
 * Populates the entire spherical volume from the Core Hub boundary (r~1.45) to the outer
 * domain shell (r~3.35), with each sector illuminating strictly from domain/pulse activity.
 */
export function ParticleField({
  count,
  animationIntensity,
  domains,
  activeEdges,
}: ParticleFieldProps) {
  const cortexRef = useRef<THREE.Points>(null);
  const ambientRef = useRef<THREE.Points>(null);
  const volumeWebRef = useRef<THREE.Group>(null);

  const sprite = useMemo(() => getSharedParticleTexture(), []);

  const { cortexGeo, ambientGeo, sectorSynapses } = useMemo(() => {
    const cortexCount = Math.floor(count * 0.87);
    const ambientCount = Math.max(80, count - cortexCount);

    const cPositions = new Float32Array(cortexCount * 3);
    const cColors = new Float32Array(cortexCount * 3);

    const coreColor = new THREE.Color('#00e5ff');
    const cobaltColor = new THREE.Color('#1d4ed8');
    const tempVec = new THREE.Vector3();
    const tempCol = new THREE.Color();

    const domainPositions = NEURAL_DOMAINS.map((d) => ({
      id: d.id,
      pos: new THREE.Vector3(...d.position),
      col: new THREE.Color(d.color),
    }));

    // Build primary + secondary branching tract curves for dense particle streams
    const tractCurves: THREE.QuadraticBezierCurve3[] = [];
    INTER_DOMAIN_LINKS.forEach(([a, b], idx) => {
      const pA = new THREE.Vector3(...DOMAIN_MAP[a].position);
      const pB = new THREE.Vector3(...DOMAIN_MAP[b].position);
      const mid = pA.clone().add(pB).multiplyScalar(0.5);
      const radial = mid.clone();
      if (radial.lengthSq() < 0.05) {
        radial.set(Math.cos(idx), 0.7, Math.sin(idx));
      }
      radial.normalize();
      const arch = a === 'core' || b === 'core' ? 0.45 : pA.distanceTo(pB) * 0.24;
      const mainMid = mid.clone().addScaledVector(radial, arch);
      tractCurves.push(new THREE.QuadraticBezierCurve3(pA, mainMid, pB));

      // Branching companion curve
      const side = new THREE.Vector3(-pB.z + pA.z, 0.35, pB.x - pA.x).normalize();
      const branchMid = mid
        .clone()
        .addScaledVector(radial, arch * 0.68)
        .addScaledVector(side, idx % 2 === 0 ? 0.42 : -0.42);
      tractCurves.push(new THREE.QuadraticBezierCurve3(pA, branchMid, pB));
    });

    const tractCutoff = Math.floor(cortexCount * 0.46);

    for (let i = 0; i < cortexCount; i++) {
      const r1 = pseudoRand(i * 3 + 1);
      const r2 = pseudoRand(i * 3 + 2);
      const r3 = pseudoRand(i * 3 + 3);

      if (i < tractCutoff) {
        const tract = tractCurves[i % tractCurves.length];
        const t = 0.05 + r1 * 0.9;
        const basePt = tract.getPoint(t);

        const spread = (0.06 + Math.sin(t * Math.PI) * 0.28) * (0.35 + r2);
        const angle = r3 * Math.PI * 2;
        const twist = t * Math.PI * 3.5 + i * 0.09;

        tempVec.set(
          basePt.x + Math.cos(angle + twist) * spread,
          basePt.y + Math.sin(angle * 1.25) * spread,
          basePt.z + Math.sin(angle + twist) * spread
        );
      } else {
        // Volumetric multi-layer spherical neural cortex (inner, mid, outer)
        const idx = i - tractCutoff;
        const total = Math.max(1, cortexCount - tractCutoff);
        const goldenAngle = Math.PI * (3 - Math.sqrt(5));
        const y = 1 - (idx / total) * 2;
        const rSlice = Math.sqrt(Math.max(0, 1 - y * y));
        const theta = goldenAngle * idx;

        const shellBand = idx % 3;
        const baseRadius =
          shellBand === 0
            ? 1.55 + r1 * 0.55
            : shellBand === 1
              ? 2.2 + r1 * 0.6
              : 2.85 + r1 * 0.58;
        const wave =
          Math.sin(theta * 3 + y * 4) * 0.16 + Math.cos(theta * 2 - y * 3) * 0.12;
        const radius = baseRadius + wave;

        tempVec.set(
          Math.cos(theta) * rSlice * radius,
          y * radius,
          Math.sin(theta) * rSlice * radius
        );
      }

      cPositions[i * 3] = tempVec.x;
      cPositions[i * 3 + 1] = tempVec.y;
      cPositions[i * 3 + 2] = tempVec.z;

      let nearest = domainPositions[0];
      let minDist = Infinity;
      for (const dp of domainPositions) {
        const d = tempVec.distanceTo(dp.pos);
        if (d < minDist) {
          minDist = d;
          nearest = dp;
        }
      }
      const influence = Math.max(0, 1 - minDist / 2.75);
      tempCol
        .copy(cobaltColor)
        .lerp(coreColor, 0.35 + r1 * 0.35)
        .lerp(nearest.col, influence * 0.85);

      cColors[i * 3] = tempCol.r;
      cColors[i * 3 + 1] = tempCol.g;
      cColors[i * 3 + 2] = tempCol.b;
    }

    const cg = new THREE.BufferGeometry();
    cg.setAttribute('position', new THREE.BufferAttribute(cPositions, 3));
    cg.setAttribute('color', new THREE.BufferAttribute(cColors, 3));

    // Subtle deep-space holographic field
    const aPositions = new Float32Array(ambientCount * 3);
    const aColors = new Float32Array(ambientCount * 3);
    for (let i = 0; i < ambientCount; i++) {
      const u = pseudoRand(i * 7 + 101);
      const v = pseudoRand(i * 7 + 102);
      const w = pseudoRand(i * 7 + 103);
      const theta = u * Math.PI * 2;
      const phi = Math.acos(2 * v - 1);
      const r = 3.85 + w * 2.5;

      aPositions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      aPositions[i * 3 + 1] = r * Math.sin(phi) * Math.sin(theta);
      aPositions[i * 3 + 2] = r * Math.cos(phi);

      tempCol.copy(cobaltColor).lerp(coreColor, u * 0.55);
      aColors[i * 3] = tempCol.r;
      aColors[i * 3 + 1] = tempCol.g;
      aColors[i * 3 + 2] = tempCol.b;
    }
    const ag = new THREE.BufferGeometry();
    ag.setAttribute('position', new THREE.BufferAttribute(aPositions, 3));
    ag.setAttribute('color', new THREE.BufferAttribute(aColors, 3));

    // Dense 3D multi-shell synaptic anchor nodes & branching filaments (264 nodes across 4 radial shells)
    const shells = [
      { radius: 1.52, count: 44 },
      { radius: 2.14, count: 68 },
      { radius: 2.74, count: 80 },
      { radius: 3.24, count: 72 },
    ];
    const anchors: Array<{ pos: THREE.Vector3; domainId: DomainId }> = [];
    const goldenAngle = Math.PI * (3 - Math.sqrt(5));
    let globalIdx = 0;

    for (const shell of shells) {
      for (let i = 0; i < shell.count; i++) {
        const y = 1 - ((i + 0.5) / shell.count) * 2;
        const rSlice = Math.sqrt(Math.max(0, 1 - y * y));
        const theta = goldenAngle * (i + globalIdx * 0.37);
        const jitter = (pseudoRand(globalIdx + 800) - 0.5) * 0.24;
        const r = shell.radius + jitter;
        const pos = new THREE.Vector3(
          Math.cos(theta) * rSlice * r,
          y * r,
          Math.sin(theta) * rSlice * r
        );

        let nearestId: DomainId = 'core';
        let bestDist = Infinity;
        for (const dp of domainPositions) {
          const d = pos.distanceTo(dp.pos);
          if (d < bestDist) {
            bestDist = d;
            nearestId = dp.id;
          }
        }
        anchors.push({ pos, domainId: nearestId });
        globalIdx++;
      }
    }

    const sectorNodeCoords: Record<DomainId, number[]> = {
      core: [],
      memory: [],
      perception: [],
      communication: [],
      integrations: [],
      knowledge: [],
    };
    const sectorLineCoords: Record<DomainId, number[]> = {
      core: [],
      memory: [],
      perception: [],
      communication: [],
      integrations: [],
      knowledge: [],
    };

    for (const a of anchors) {
      sectorNodeCoords[a.domainId].push(a.pos.x, a.pos.y, a.pos.z);
    }

    for (let i = 0; i < anchors.length; i++) {
      let connectionsForNode = 0;
      for (let j = i + 1; j < anchors.length; j++) {
        const dist = anchors[i].pos.distanceTo(anchors[j].pos);
        if (dist < 1.08 && connectionsForNode < 7) {
          const bucket = anchors[i].domainId;
          sectorLineCoords[bucket].push(
            anchors[i].pos.x,
            anchors[i].pos.y,
            anchors[i].pos.z,
            anchors[j].pos.x,
            anchors[j].pos.y,
            anchors[j].pos.z
          );
          connectionsForNode++;
        }
      }
    }

    const synapses = NEURAL_DOMAINS.map((d) => {
      const nodeGeo = new THREE.BufferGeometry();
      nodeGeo.setAttribute('position', new THREE.Float32BufferAttribute(sectorNodeCoords[d.id], 3));

      const lineGeo = new THREE.BufferGeometry();
      lineGeo.setAttribute('position', new THREE.Float32BufferAttribute(sectorLineCoords[d.id], 3));

      return { domainId: d.id, color: d.color, glowColor: d.glowColor, nodeGeo, lineGeo };
    });

    return { cortexGeo: cg, ambientGeo: ag, sectorSynapses: synapses };
  }, [count]);

  const coreActivation = domains.core.activation;

  const activePulseDomains = useMemo(() => {
    const set = new Set<string>();
    activeEdges.forEach((edge) => {
      const [a, b] = edge.split('-');
      if (a) set.add(a);
      if (b) set.add(b);
    });
    return set;
  }, [activeEdges]);

  useFrame((state, delta) => {
    const speed = animationIntensity * (1 + coreActivation * 0.22);
    const t = state.clock.elapsedTime;

    if (cortexRef.current) {
      cortexRef.current.rotation.y += delta * 0.024 * speed;
      cortexRef.current.rotation.x = Math.sin(t * 0.14) * 0.035;
    }
    if (volumeWebRef.current) {
      volumeWebRef.current.rotation.y += delta * 0.024 * speed;
      volumeWebRef.current.rotation.x = Math.sin(t * 0.14) * 0.035;
    }
    if (ambientRef.current) {
      ambientRef.current.rotation.y -= delta * 0.012 * speed;
    }
  });

  return (
    <group>
      {/* Flowing cortex & tract particles */}
      <points ref={cortexRef} geometry={cortexGeo}>
        <pointsMaterial
          size={0.078}
          map={sprite}
          vertexColors
          transparent
          opacity={0.62}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
          sizeAttenuation
        />
      </points>

      {/* Volumetric synaptic junctions & branching cortical filaments grouped by domain */}
      <group ref={volumeWebRef}>
        {sectorSynapses.map(({ domainId, color, glowColor, nodeGeo, lineGeo }) => {
          const act = domains[domainId].activation;
          const isPulseLinked = activePulseDomains.has(domainId);
          const boost = Math.max(Math.max(0, act - 0.14) * 1.15, isPulseLinked ? 0.6 : 0);
          const lineOpacity = 0.065 + boost * 0.48;
          const nodeOpacity = 0.2 + boost * 0.72;

          return (
            <group key={domainId}>
              <lineSegments geometry={lineGeo}>
                <lineBasicMaterial
                  color={color}
                  transparent
                  opacity={Math.min(0.68, lineOpacity)}
                  blending={THREE.AdditiveBlending}
                  depthWrite={false}
                />
              </lineSegments>
              <points geometry={nodeGeo}>
                <pointsMaterial
                  size={0.072 + boost * 0.03}
                  map={sprite}
                  color={glowColor}
                  transparent
                  opacity={Math.min(0.95, nodeOpacity)}
                  blending={THREE.AdditiveBlending}
                  depthWrite={false}
                  sizeAttenuation
                />
              </points>
            </group>
          );
        })}
      </group>

      {/* Subtle outer depth dust */}
      <points ref={ambientRef} geometry={ambientGeo}>
        <pointsMaterial
          size={0.062}
          map={sprite}
          vertexColors
          transparent
          opacity={0.34}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
          sizeAttenuation
        />
      </points>
    </group>
  );
}
