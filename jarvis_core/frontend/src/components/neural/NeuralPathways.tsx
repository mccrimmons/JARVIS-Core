import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { Line } from '@react-three/drei';
import * as THREE from 'three';
import { DOMAIN_MAP, INTER_DOMAIN_LINKS } from '../../config/domains';
import { DomainId, DomainRuntimeState, NeuralPulse } from '../../types/neural';
import { getSharedGlowTexture } from './glowTexture';

function buildCurveBetween(
  from: DomainId,
  to: DomainId,
  branchBias = 0
): THREE.CatmullRomCurve3 {
  const start = new THREE.Vector3(...DOMAIN_MAP[from].position);
  const end = new THREE.Vector3(...DOMAIN_MAP[to].position);
  const chord = end.clone().sub(start);
  const dist = chord.length();

  const mid = start.clone().add(end).multiplyScalar(0.5);
  const perp = new THREE.Vector3(-chord.z, chord.y * 0.28 + 0.36, chord.x);
  if (perp.lengthSq() < 0.001) {
    perp.set(0.4, 0.7, 0.2);
  }
  perp.normalize();

  const isCoreLink = from === 'core' || to === 'core';
  const radial = mid.clone();
  if (radial.lengthSq() < 0.02) {
    radial.copy(perp);
  } else {
    radial.normalize();
  }

  const ctrl1 = start
    .clone()
    .lerp(end, 0.3)
    .addScaledVector(radial, isCoreLink ? 0.38 : dist * 0.19)
    .addScaledVector(perp, (isCoreLink ? 0.24 : 0.14) + branchBias * 0.42);

  const ctrl2 = start
    .clone()
    .lerp(end, 0.7)
    .addScaledVector(radial, isCoreLink ? 0.32 : dist * 0.18)
    .addScaledVector(perp, (isCoreLink ? -0.18 : 0.1) - branchBias * 0.32);

  return new THREE.CatmullRomCurve3([start, ctrl1, ctrl2, end]);
}

function easeInOutSine(t: number): number {
  return -(Math.cos(Math.PI * t) - 1) / 2;
}

interface PulsePacketProps {
  pulse: NeuralPulse;
}

/**
 * Multi-packet holographic signal wave travelling along a curved pathway and its
 * secondary branching fibers, with fading comet trails and communication ripple.
 */
function PulsePacket({ pulse }: PulsePacketProps) {
  const headRef = useRef<THREE.Mesh>(null);
  const haloRef = useRef<THREE.Sprite>(null);
  const trailRefs = [
    useRef<THREE.Mesh>(null),
    useRef<THREE.Mesh>(null),
    useRef<THREE.Mesh>(null),
    useRef<THREE.Mesh>(null),
  ];
  const branchARef = useRef<THREE.Mesh>(null);
  const branchBRef = useRef<THREE.Mesh>(null);
  const commWaveRef = useRef<THREE.Mesh>(null);

  const glowMap = useMemo(() => getSharedGlowTexture(), []);

  const { primaryCurve, branchCurveA, branchCurveB } = useMemo(
    () => ({
      primaryCurve: buildCurveBetween(pulse.from, pulse.to, 0),
      branchCurveA: buildCurveBetween(pulse.from, pulse.to, 0.85),
      branchCurveB: buildCurveBetween(pulse.from, pulse.to, -0.85),
    }),
    [pulse.from, pulse.to]
  );

  const destPos = useMemo(() => new THREE.Vector3(...DOMAIN_MAP[pulse.to].position), [pulse.to]);

  useFrame(() => {
    const now = Date.now();
    const raw = Math.min(1, Math.max(0, (now - pulse.startedAt) / pulse.durationMs));
    const progress = easeInOutSine(raw);
    const envelope = Math.sin(raw * Math.PI);

    const pos = primaryCurve.getPoint(progress);
    if (headRef.current) {
      headRef.current.position.copy(pos);
      headRef.current.scale.setScalar(0.9 + envelope * 0.65);
    }
    if (haloRef.current) {
      haloRef.current.position.copy(pos);
      const haloSize = 0.45 + envelope * 0.42;
      haloRef.current.scale.set(haloSize, haloSize, 1);
    }

    const trailOffsets = [0.04, 0.085, 0.135, 0.19];
    trailRefs.forEach((ref, idx) => {
      if (ref.current) {
        const tp = Math.max(0, progress - trailOffsets[idx]);
        ref.current.position.copy(primaryCurve.getPoint(tp));
        ref.current.visible = raw > trailOffsets[idx] * 0.4;
      }
    });

    // Secondary companion particles along branching pathways
    if (branchARef.current) {
      const pA = Math.min(1, Math.max(0, raw * 0.96));
      branchARef.current.position.copy(branchCurveA.getPoint(easeInOutSine(pA)));
      branchARef.current.scale.setScalar(0.65 + envelope * 0.45);
    }
    if (branchBRef.current) {
      const pB = Math.min(1, Math.max(0, (raw - 0.1) * 1.05));
      branchBRef.current.position.copy(branchCurveB.getPoint(easeInOutSine(pB)));
      branchBRef.current.visible = raw > 0.1;
      branchBRef.current.scale.setScalar(0.6 + envelope * 0.4);
    }

    // Coordinated outward ripple when signalling Communication
    if (commWaveRef.current && pulse.to === 'communication') {
      const rippleT = Math.max(0, (raw - 0.65) / 0.35);
      commWaveRef.current.visible = rippleT > 0;
      if (rippleT > 0) {
        commWaveRef.current.position.copy(destPos);
        commWaveRef.current.scale.setScalar(0.3 + rippleT * 1.45);
        const mat = commWaveRef.current.material as THREE.MeshBasicMaterial;
        mat.opacity = (1 - rippleT) * 0.72;
      }
    }
  });

  return (
    <group>
      <sprite ref={haloRef} scale={[0.55, 0.55, 1]}>
        <spriteMaterial
          map={glowMap}
          color={pulse.color}
          transparent
          opacity={0.95}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
        />
      </sprite>
      <mesh ref={headRef}>
        <sphereGeometry args={[0.072, 12, 12]} />
        <meshBasicMaterial color="#ffffff" transparent opacity={0.98} blending={THREE.AdditiveBlending} />
      </mesh>
      <mesh ref={trailRefs[0]}>
        <sphereGeometry args={[0.056, 10, 10]} />
        <meshBasicMaterial color={pulse.color} transparent opacity={0.88} blending={THREE.AdditiveBlending} />
      </mesh>
      <mesh ref={trailRefs[1]}>
        <sphereGeometry args={[0.044, 8, 8]} />
        <meshBasicMaterial color={pulse.color} transparent opacity={0.62} blending={THREE.AdditiveBlending} />
      </mesh>
      <mesh ref={trailRefs[2]}>
        <sphereGeometry args={[0.032, 8, 8]} />
        <meshBasicMaterial color={pulse.color} transparent opacity={0.38} blending={THREE.AdditiveBlending} />
      </mesh>
      <mesh ref={trailRefs[3]}>
        <sphereGeometry args={[0.022, 8, 8]} />
        <meshBasicMaterial color={pulse.color} transparent opacity={0.2} blending={THREE.AdditiveBlending} />
      </mesh>

      {/* Branching companion packets */}
      <mesh ref={branchARef}>
        <sphereGeometry args={[0.045, 8, 8]} />
        <meshBasicMaterial color={pulse.color} transparent opacity={0.82} blending={THREE.AdditiveBlending} />
      </mesh>
      <mesh ref={branchBRef}>
        <sphereGeometry args={[0.04, 8, 8]} />
        <meshBasicMaterial color="#e0f2fe" transparent opacity={0.74} blending={THREE.AdditiveBlending} />
      </mesh>

      {pulse.to === 'communication' && (
        <mesh ref={commWaveRef} visible={false} rotation={[Math.PI / 2.3, 0.2, 0]}>
          <ringGeometry args={[0.35, 0.42, 36]} />
          <meshBasicMaterial
            color="#2dd4bf"
            transparent
            opacity={0.7}
            side={THREE.DoubleSide}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
          />
        </mesh>
      )}
    </group>
  );
}

interface NeuralPathwaysProps {
  domains: Record<DomainId, DomainRuntimeState>;
  pulses: NeuralPulse[];
}

export function NeuralPathways({ domains, pulses }: NeuralPathwaysProps) {
  // Memoize all primary curves + branching secondary LineSegments + inter-pathway bridges once
  const { linkGeometries, bridgeGeo } = useMemo(() => {
    const midpoints: THREE.Vector3[] = [];

    const links = INTER_DOMAIN_LINKS.map(([a, b]) => {
      const isCoreLink = a === 'core' || b === 'core';
      const primaryCurve = buildCurveBetween(a, b, 0);
      const branchA = buildCurveBetween(a, b, 0.85);
      const branchB = buildCurveBetween(a, b, -0.85);

      midpoints.push(primaryCurve.getPoint(0.5));

      const branchSegCoords: number[] = [];
      [branchA, branchB].forEach((curve) => {
        const pts = curve.getPoints(22);
        for (let i = 0; i < pts.length - 1; i++) {
          branchSegCoords.push(
            pts[i].x,
            pts[i].y,
            pts[i].z,
            pts[i + 1].x,
            pts[i + 1].y,
            pts[i + 1].z
          );
        }
      });

      const branchGeo = new THREE.BufferGeometry();
      branchGeo.setAttribute('position', new THREE.Float32BufferAttribute(branchSegCoords, 3));

      return {
        key: `${a}-${b}`,
        a,
        b,
        isCoreLink,
        primaryPoints: primaryCurve
          .getPoints(36)
          .map((v) => [v.x, v.y, v.z] as [number, number, number]),
        branchGeo,
      };
    });

    // Subtle secondary bridges connecting neighboring pathway midpoints
    const bridgeCoords: number[] = [];
    for (let i = 0; i < midpoints.length; i++) {
      for (let j = i + 1; j < midpoints.length; j++) {
        if (midpoints[i].distanceTo(midpoints[j]) < 2.25) {
          bridgeCoords.push(
            midpoints[i].x,
            midpoints[i].y,
            midpoints[i].z,
            midpoints[j].x,
            midpoints[j].y,
            midpoints[j].z
          );
        }
      }
    }
    const bGeo = new THREE.BufferGeometry();
    bGeo.setAttribute('position', new THREE.Float32BufferAttribute(bridgeCoords, 3));

    return { linkGeometries: links, bridgeGeo: bGeo };
  }, []);

  const anyActive = pulses.length > 0;

  return (
    <group>
      {/* Subtle secondary connections between neighboring pathways */}
      <lineSegments geometry={bridgeGeo}>
        <lineBasicMaterial
          color="#38bdf8"
          transparent
          opacity={anyActive ? 0.14 : 0.065}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
        />
      </lineSegments>

      {linkGeometries.map(({ key, a, b, isCoreLink, primaryPoints, branchGeo }) => {
        const activePulse = pulses.find(
          (p) => (p.from === a && p.to === b) || (p.from === b && p.to === a)
        );

        // Targeted activation: Core trunks follow the outer domain's activation (not global core bleed)
        const nonCoreDomain = a === 'core' ? b : b === 'core' ? a : null;
        const routeActivity = nonCoreDomain
          ? Math.min(1, domains[nonCoreDomain].activation + domains.core.activation * 0.12)
          : Math.max(domains[a].activation, domains[b].activation);

        const isIlluminated = Boolean(activePulse) || routeActivity > 0.36;

        const dominantColor = activePulse
          ? activePulse.color
          : nonCoreDomain
            ? DOMAIN_MAP[nonCoreDomain].glowColor
            : domains[a].activation >= domains[b].activation
              ? DOMAIN_MAP[a].glowColor
              : DOMAIN_MAP[b].glowColor;

        const restingColor = isCoreLink
          ? DOMAIN_MAP[nonCoreDomain ?? b].color
          : '#1e40af';

        const primaryOpacity = activePulse
          ? 0.94
          : isIlluminated
            ? 0.36 + routeActivity * 0.45
            : isCoreLink
              ? 0.15
              : 0.08;

        const branchOpacity = activePulse
          ? 0.56
          : isIlluminated
            ? 0.18 + routeActivity * 0.25
            : 0.055;

        return (
          <group key={key}>
            <Line
              points={primaryPoints}
              color={isIlluminated ? dominantColor : restingColor}
              lineWidth={activePulse ? 2.5 : isIlluminated ? 1.65 : isCoreLink ? 1.0 : 0.75}
              transparent
              opacity={Math.min(0.95, primaryOpacity)}
            />
            <lineSegments geometry={branchGeo}>
              <lineBasicMaterial
                color={isIlluminated ? dominantColor : restingColor}
                transparent
                opacity={Math.min(0.6, branchOpacity)}
                blending={THREE.AdditiveBlending}
                depthWrite={false}
              />
            </lineSegments>
          </group>
        );
      })}

      {pulses.map((pulse) => (
        <PulsePacket key={pulse.id} pulse={pulse} />
      ))}
    </group>
  );
}
